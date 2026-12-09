import type { Json, TemplateQuestion } from "../types";
import type { Answers } from "../engine/schema";
import { isAnswered } from "../engine/values";
import { formatNaira } from "../engine/format";
import { isValidIsoDate } from "./input";
import { fieldName, getOptions, inputName, type FieldErrors, type QuestionStep } from "./model";
import { isVisible } from "./steps";

function rule(question: TemplateQuestion, name: string): Json | undefined {
  const rules = question.validation;
  if (rules === null || typeof rules !== "object" || Array.isArray(rules)) return undefined;
  return rules[name];
}

function numberRule(question: TemplateQuestion, name: string): number | null {
  const value = rule(question, name);
  return typeof value === "number" ? value : null;
}

/** Checks one stored value against its question. Returns a message, or null when it is fine. */
export function checkValue(question: TemplateQuestion, value: Json): string | null {
  switch (question.field_type) {
    case "text":
    case "textarea": {
      if (typeof value !== "string") return "Enter text.";
      const min = numberRule(question, "minLength");
      const max = numberRule(question, "maxLength");
      if (min !== null && value.length < min) return `Use at least ${min} characters.`;
      if (max !== null && value.length > max) return `Use at most ${max} characters.`;
      return null;
    }
    case "phone":
      return typeof value === "string" && /^\+?[\d\s\-()]{7,20}$/.test(value)
        ? null
        : "Enter a valid phone number.";
    case "email":
      return typeof value === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
        ? null
        : "Enter a valid email address.";
    case "number": {
      if (typeof value !== "number" || !Number.isFinite(value)) return "Enter a number.";
      const min = numberRule(question, "min");
      const max = numberRule(question, "max");
      if (min !== null && value < min) return `Enter ${min} or more.`;
      if (max !== null && value > max) return `Enter ${max} or less.`;
      return null;
    }
    case "money": {
      if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
        return "Enter a valid amount.";
      }
      const min = numberRule(question, "min");
      const max = numberRule(question, "max");
      if (min !== null && value < min) return `Enter at least ${formatNaira(min) ?? min}.`;
      if (max !== null && value > max) return `Enter no more than ${formatNaira(max) ?? max}.`;
      return null;
    }
    case "date": {
      if (typeof value !== "string" || !isValidIsoDate(value)) return "Enter a valid date.";
      const min = rule(question, "min");
      const max = rule(question, "max");
      if (typeof min === "string" && value < min) return `Choose a date on or after ${min}.`;
      if (typeof max === "string" && value > max) return `Choose a date on or before ${max}.`;
      return null;
    }
    case "select":
      return typeof value === "string" && getOptions(question).some((o) => o.value === value)
        ? null
        : "Choose one of the options.";
    case "yesno":
      return typeof value === "boolean" ? null : "Choose yes or no.";
    default:
      return "This question has an unsupported type.";
  }
}

/**
 * Validates stored answers against the questions of the given steps. Hidden
 * questions are skipped. Optional groups may be empty, and a group with a
 * required field needs at least one row.
 */
export function validateAnswers(steps: QuestionStep[], answers: Answers): FieldErrors {
  const errors: FieldErrors = {};

  for (const step of steps) {
    for (const item of step.items) {
      if (item.kind === "field") {
        const question = item.question;
        if (!isVisible(question, answers)) continue;
        const value = answers[question.field_key];
        if (value === undefined || !isAnswered(value)) {
          if (question.required) errors[question.field_key] = "This field is required.";
          continue;
        }
        const message = checkValue(question, value);
        if (message !== null) errors[question.field_key] = message;
        continue;
      }

      const stored = answers[item.groupKey];
      const rows: Json[] = Array.isArray(stored) ? stored : [];
      if (rows.length < item.minRows) {
        errors[item.groupKey] = `Add at least one ${item.label.toLowerCase()}.`;
        continue;
      }
      if (rows.length > item.maxRows) {
        errors[item.groupKey] = `Add no more than ${item.maxRows} entries.`;
        continue;
      }
      rows.forEach((row, index) => {
        for (const field of item.fields) {
          if (!isVisible(field, answers, { item: row, index: index + 1, count: rows.length })) continue;
          const value =
            row !== null && typeof row === "object" && !Array.isArray(row)
              ? row[fieldName(field)]
              : undefined;
          const key = inputName(field, index);
          if (value === undefined || !isAnswered(value)) {
            if (field.required) errors[key] = "This field is required.";
            continue;
          }
          const message = checkValue(field, value);
          if (message !== null) errors[key] = message;
        }
      });
    }
  }
  return errors;
}

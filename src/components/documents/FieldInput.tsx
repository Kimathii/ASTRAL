"use client";

import type { ReactNode } from "react";
import { getOptions } from "@/lib/documents/questionnaire/model";
import type { TemplateQuestion } from "@/lib/documents/types";

type Props = {
  question: TemplateQuestion;
  /** The input name: the field_key, or group.rowIndex.field inside a group. */
  name: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
};

const inputClass =
  "w-full rounded-lg border border-line bg-white px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-blue/30";

export function FieldInput({ question, name, value, onChange, error }: Props) {
  const label = (
    <>
      {question.question_text}
      {!question.required && <span className="ml-1 font-normal text-slate">(optional)</span>}
    </>
  );
  const help = question.help_text ? (
    <span className="text-xs text-slate">{question.help_text}</span>
  ) : null;
  const problem = error ? (
    <span role="alert" className="text-xs text-red-700">
      {error}
    </span>
  ) : null;
  const invalid = error ? true : undefined;

  if (question.field_type === "yesno") {
    return (
      <fieldset className="flex flex-col gap-1">
        <legend className="text-sm font-medium text-ink">{label}</legend>
        <div className="mt-1 flex gap-5">
          {(["yes", "no"] as const).map((choice) => (
            <label key={choice} className="flex items-center gap-2 text-sm text-ink">
              <input
                type="radio"
                name={name}
                value={choice}
                checked={value === choice}
                onChange={() => onChange(choice)}
              />
              {choice === "yes" ? "Yes" : "No"}
            </label>
          ))}
        </div>
        {help}
        {problem}
      </fieldset>
    );
  }

  let control: ReactNode;
  if (question.field_type === "textarea") {
    control = (
      <textarea
        id={name}
        name={name}
        rows={3}
        value={value}
        aria-invalid={invalid}
        onChange={(event) => onChange(event.target.value)}
        className={inputClass}
      />
    );
  } else if (question.field_type === "select") {
    control = (
      <select
        id={name}
        name={name}
        value={value}
        aria-invalid={invalid}
        onChange={(event) => onChange(event.target.value)}
        className={inputClass}
      >
        <option value="">Choose...</option>
        {getOptions(question).map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    );
  } else if (question.field_type === "money") {
    control = (
      <div className="flex items-center rounded-lg border border-line bg-white focus-within:ring-2 focus-within:ring-blue/30">
        <span className="pl-3 text-sm text-slate">₦</span>
        <input
          id={name}
          name={name}
          type="text"
          inputMode="decimal"
          value={value}
          aria-invalid={invalid}
          onChange={(event) => onChange(event.target.value)}
          className="w-full rounded-lg bg-transparent px-2 py-2 text-sm text-ink focus:outline-none"
        />
      </div>
    );
  } else {
    const type =
      question.field_type === "date"
        ? "date"
        : question.field_type === "email"
          ? "email"
          : question.field_type === "phone"
            ? "tel"
            : "text";
    control = (
      <input
        id={name}
        name={name}
        type={type}
        inputMode={question.field_type === "number" ? "decimal" : undefined}
        value={value}
        aria-invalid={invalid}
        onChange={(event) => onChange(event.target.value)}
        className={inputClass}
      />
    );
  }

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={name} className="text-sm font-medium text-ink">
        {label}
      </label>
      {control}
      {help}
      {problem}
    </div>
  );
}

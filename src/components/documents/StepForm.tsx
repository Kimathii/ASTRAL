"use client";

import { useActionState, useMemo, useState } from "react";
import type { StepState } from "@/lib/documents/document-actions";
import type { Answers } from "@/lib/documents/engine/schema";
import { removeGroupRow, rowObject, type FormValues } from "@/lib/documents/questionnaire/form";
import { parseStepInput } from "@/lib/documents/questionnaire/input";
import { inputName, type GroupItem, type QuestionStep } from "@/lib/documents/questionnaire/model";
import { isVisible } from "@/lib/documents/questionnaire/steps";
import { FieldInput } from "./FieldInput";

type Props = {
  /** saveStepAction with the document id and step number already bound. */
  action: (previous: StepState, formData: FormData) => Promise<StepState>;
  step: QuestionStep;
  initialValues: FormValues;
  initialRowCounts: Record<string, number>;
  /** Everything saved so far, so a question can depend on an answer from another step. */
  storedAnswers: Answers;
  stepNumber: number;
  totalSteps: number;
};

const primary =
  "rounded-lg bg-navy px-4 py-2 text-sm font-medium text-white disabled:opacity-60";
const secondary =
  "rounded-lg border border-line bg-white px-4 py-2 text-sm font-medium text-ink hover:bg-mist disabled:opacity-60";

export function StepForm({
  action,
  step,
  initialValues,
  initialRowCounts,
  storedAnswers,
  stepNumber,
  totalSteps,
}: Props) {
  const [state, formAction, pending] = useActionState(action, null);
  const [values, setValues] = useState<FormValues>(initialValues);
  const [rowCounts, setRowCounts] = useState<Record<string, number>>(initialRowCounts);

  // What is typed now, laid over what is saved, decides which questions show.
  const answers = useMemo<Answers>(
    () => ({ ...storedAnswers, ...parseStepInput(step, values).answers }),
    [storedAnswers, step, values]
  );
  const errors = state?.errors ?? {};

  function setValue(name: string, value: string) {
    setValues((previous) => ({ ...previous, [name]: value }));
  }

  function renderGroup(group: GroupItem) {
    const count = rowCounts[group.groupKey] ?? 0;
    const rows = Array.from({ length: count }, (_, index) => index);
    const noun = group.label.toLowerCase();

    return (
      <section key={group.groupKey} className="flex flex-col gap-3">
        <h2 className="text-base font-semibold text-navy">{group.label}s</h2>
        {errors[group.groupKey] && (
          <p role="alert" className="text-sm text-red-700">
            {errors[group.groupKey]}
          </p>
        )}
        {rows.map((index) => {
          const item = rowObject(group, index, values);
          const visible = group.fields.filter((field) =>
            isVisible(field, answers, { item, index: index + 1, count })
          );
          return (
            <div key={index} className="rounded-xl border border-line bg-white p-4">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-medium text-ink">
                  {group.label} {index + 1}
                </h3>
                {count > group.minRows && (
                  <button
                    type="button"
                    onClick={() => {
                      setValues((previous) => removeGroupRow(previous, group, index, count));
                      setRowCounts((previous) => ({ ...previous, [group.groupKey]: count - 1 }));
                    }}
                    className="text-sm text-slate hover:text-ink"
                  >
                    Remove
                  </button>
                )}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {visible.map((field) => {
                  const name = inputName(field, index);
                  return (
                    <FieldInput
                      key={name}
                      question={field}
                      name={name}
                      value={values[name] ?? ""}
                      onChange={(value) => setValue(name, value)}
                      error={errors[name]}
                    />
                  );
                })}
              </div>
            </div>
          );
        })}
        {count < group.maxRows && (
          <button
            type="button"
            onClick={() => setRowCounts((previous) => ({ ...previous, [group.groupKey]: count + 1 }))}
            className={`${secondary} self-start`}
          >
            {count === 0 ? `Add ${noun}` : `Add another ${noun}`}
          </button>
        )}
      </section>
    );
  }

  return (
    <form action={formAction} className="flex flex-col gap-6">
      {/* Pressing Enter in a field submits with the first submit button, so a hidden one makes that a plain save. */}
      <button type="submit" name="intent" value="save" className="sr-only" tabIndex={-1} aria-hidden="true">
        Save
      </button>

      {state?.message && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {state.message}
        </p>
      )}
      {state?.errors && Object.keys(state.errors).length > 0 && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          Some answers could not be read. Fix the fields marked below, then save again.
        </p>
      )}

      {step.items.map((item) => {
        if (item.kind === "group") return renderGroup(item);
        const question = item.question;
        if (!isVisible(question, answers)) return null;
        return (
          <FieldInput
            key={question.field_key}
            question={question}
            name={question.field_key}
            value={values[question.field_key] ?? ""}
            onChange={(value) => setValue(question.field_key, value)}
            error={errors[question.field_key]}
          />
        );
      })}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <button type="submit" name="intent" value="back" disabled={pending} className={secondary}>
          {stepNumber === 1 ? "Save and go to overview" : "Save and go back"}
        </button>
        <div className="flex items-center gap-3">
          {state?.saved && (
            <span role="status" className="text-sm text-slate">
              Saved.
            </span>
          )}
          <button type="submit" name="intent" value="save" disabled={pending} className={secondary}>
            Save
          </button>
          <button type="submit" name="intent" value="next" disabled={pending} className={primary}>
            {pending ? "Saving..." : stepNumber === totalSteps ? "Save and finish" : "Save and continue"}
          </button>
        </div>
      </div>
    </form>
  );
}

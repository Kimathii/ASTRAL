import type { ResolvedClause, ResolvedDocument } from "@/lib/documents/engine";
import { splitMissing } from "@/lib/documents/questionnaire/review";

// Shows a resolved document. Gaps ([[field_key]] in the text) are highlighted so
// they cannot be mistaken for real content.

function Text({ value }: { value: string }) {
  return (
    <>
      {splitMissing(value).map((part, index) =>
        part.kind === "missing" ? (
          <mark key={index} className="rounded bg-amber-100 px-1 text-amber-900">
            [{part.value}]
          </mark>
        ) : (
          <span key={index}>{part.value}</span>
        )
      )}
    </>
  );
}

function ClauseView({ clause, depth }: { clause: ResolvedClause; depth: number }) {
  const prefix = clause.number ? `${clause.number}. ` : "";
  return (
    <div className={depth > 0 ? "mt-3 pl-6" : "mt-5"}>
      {clause.title && (
        <p className="text-sm font-semibold text-ink">
          {prefix}
          <Text value={clause.title} />
        </p>
      )}
      {clause.paragraphs.map((paragraph, index) => (
        <p key={index} className="mt-1 whitespace-pre-line text-sm leading-relaxed text-ink">
          {index === 0 && !clause.title ? prefix : ""}
          <Text value={paragraph} />
        </p>
      ))}
      {clause.children.map((child, index) => (
        <ClauseView key={`${child.id}-${index}`} clause={child} depth={depth + 1} />
      ))}
    </div>
  );
}

function Notices({ notices }: { notices: string[] }) {
  return (
    <div className="rounded-lg bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-800">
      {notices.map((notice, index) => (
        <p key={index} className={index > 0 ? "mt-1" : undefined}>
          {notice}
        </p>
      ))}
    </div>
  );
}

export function DocumentPreview({ document }: { document: ResolvedDocument }) {
  return (
    <article className="rounded-xl border border-line bg-white p-8 shadow-sm">
      <Notices notices={document.notices} />

      <h2 className="mt-6 text-center text-lg font-semibold text-navy">
        <Text value={document.title} />
      </h2>

      {document.sections.map((section) => (
        <section key={section.id} className="mt-8">
          {section.heading && (
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate">
              <Text value={section.heading} />
            </h3>
          )}
          {section.clauses.map((clause, index) => (
            <ClauseView key={`${clause.id}-${index}`} clause={clause} depth={0} />
          ))}
        </section>
      ))}

      <div className="mt-10 border-t border-line pt-4">
        <Notices notices={document.notices} />
      </div>
    </article>
  );
}

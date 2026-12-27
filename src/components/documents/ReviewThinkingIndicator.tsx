type Props = {
  title?: string;
  detail?: string;
};

const DOT_DELAYS = ["-0.3s", "-0.15s", "0s"];

export function ReviewThinkingIndicator({
  title = "AI is reviewing your document",
  detail = "Reading clauses, checking evidence and preparing findings. Please keep this page open.",
}: Props) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="mt-4 flex w-full items-start gap-3 rounded-xl border border-blue/15 bg-ice px-4 py-3"
    >
      <span
        aria-hidden="true"
        className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white shadow-xs"
      >
        <span className="absolute inset-0 animate-spin rounded-full border-2 border-blue/10 border-t-blue motion-reduce:animate-none" />
        <span className="flex items-center gap-[3px]">
          {DOT_DELAYS.map((delay) => (
            <span
              key={delay}
              className="block h-1.5 w-1.5 animate-bounce rounded-full bg-blue motion-reduce:animate-none"
              style={{ animationDelay: delay }}
            />
          ))}
        </span>
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-navy">{title}</span>
        <span className="mt-0.5 block text-xs leading-relaxed text-slate">{detail}</span>
      </span>
    </div>
  );
}

import type { Json } from "../types";
import { toNumber } from "./values";

export type FormatFailure = "unknown_format" | "invalid_value";
export type FormatResult =
  | { ok: true; text: string }
  | { ok: false; reason: FormatFailure };

const ok = (text: string): FormatResult => ({ ok: true, text });
const fail = (reason: FormatFailure): FormatResult => ({ ok: false, reason });

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const ONES = [
  "Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
  "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
  "Seventeen", "Eighteen", "Nineteen",
];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

export function groupDigits(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/** Money is whole kobo. 150000000 kobo is ₦1,500,000.00. */
export function formatNaira(kobo: number): string | null {
  if (!Number.isSafeInteger(kobo) || kobo < 0) return null;
  const naira = Math.floor(kobo / 100);
  const remainder = kobo % 100;
  return `₦${groupDigits(String(naira))}.${String(remainder).padStart(2, "0")}`;
}

function below100(n: number): string {
  if (n < 20) return ONES[n];
  const tens = TENS[Math.floor(n / 10)];
  const ones = n % 10;
  return ones === 0 ? tens : `${tens}-${ONES[ones]}`;
}

function below1000(n: number): string {
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  if (hundreds === 0) return below100(rest);
  if (rest === 0) return `${ONES[hundreds]} Hundred`;
  return `${ONES[hundreds]} Hundred and ${below100(rest)}`;
}

function integerToWords(n: number): string {
  if (n === 0) return "Zero";
  const scales: Array<[number, string]> = [
    [1e12, "Trillion"],
    [1e9, "Billion"],
    [1e6, "Million"],
    [1e3, "Thousand"],
  ];
  const parts: string[] = [];
  let rest = n;
  for (const [size, name] of scales) {
    if (rest >= size) {
      parts.push(`${below1000(Math.floor(rest / size))} ${name}`);
      rest = rest % size;
    }
  }
  if (rest > 0) {
    parts.push(parts.length > 0 && rest < 100 ? `and ${below100(rest)}` : below1000(rest));
  }
  return parts.join(" ");
}

/** 150000000 kobo becomes "One Million Five Hundred Thousand Naira". */
export function nairaWords(kobo: number): string | null {
  if (!Number.isSafeInteger(kobo) || kobo < 0) return null;
  const naira = Math.floor(kobo / 100);
  const remainder = kobo % 100;
  if (naira >= 1e15) return null;
  if (naira > 0 && remainder > 0) return `${integerToWords(naira)} Naira and ${below100(remainder)} Kobo`;
  if (naira > 0) return `${integerToWords(naira)} Naira`;
  if (remainder > 0) return `${below100(remainder)} Kobo`;
  return "Zero Naira";
}

function parseIsoDate(value: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12) return null;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  if (day < 1 || day > daysInMonth) return null;
  return { year, month, day };
}

function ordinal(n: number): string {
  const lastTwo = n % 100;
  if (lastTwo >= 11 && lastTwo <= 13) return `${n}th`;
  switch (n % 10) {
    case 1: return `${n}st`;
    case 2: return `${n}nd`;
    case 3: return `${n}rd`;
    default: return `${n}th`;
  }
}

/** "A", "A and B", "A, B and C". */
export function formatList(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/**
 * Turns an answer into text. Formats: text (default), upper, lower, number,
 * naira, naira_words, date, date_ordinal, list. Arrays are formatted item by
 * item and joined as a list.
 */
export function applyFormat(value: Json, format: string | null): FormatResult {
  if (Array.isArray(value)) {
    const inner = format === "list" ? null : format;
    const texts: string[] = [];
    for (const item of value) {
      const result = applyFormat(item, inner);
      if (!result.ok) return result;
      texts.push(result.text);
    }
    return texts.length === 0 ? fail("invalid_value") : ok(formatList(texts));
  }
  if (value === null || typeof value === "object") return fail("invalid_value");

  switch (format) {
    case null:
    case "text":
    case "list":
      return ok(String(value));
    case "upper":
      return ok(String(value).toUpperCase());
    case "lower":
      return ok(String(value).toLowerCase());
    case "number": {
      const n = toNumber(value);
      if (n === null) return fail("invalid_value");
      const [integer, fraction] = String(n).split(".");
      const negative = integer.startsWith("-");
      const grouped = groupDigits(negative ? integer.slice(1) : integer);
      return ok(`${negative ? "-" : ""}${grouped}${fraction ? `.${fraction}` : ""}`);
    }
    case "naira": {
      const n = toNumber(value);
      const text = n === null ? null : formatNaira(n);
      return text === null ? fail("invalid_value") : ok(text);
    }
    case "naira_words": {
      const n = toNumber(value);
      const text = n === null ? null : nairaWords(n);
      return text === null ? fail("invalid_value") : ok(text);
    }
    case "date": {
      const date = typeof value === "string" ? parseIsoDate(value) : null;
      return date === null
        ? fail("invalid_value")
        : ok(`${date.day} ${MONTHS[date.month - 1]} ${date.year}`);
    }
    case "date_ordinal": {
      const date = typeof value === "string" ? parseIsoDate(value) : null;
      return date === null
        ? fail("invalid_value")
        : ok(`${ordinal(date.day)} day of ${MONTHS[date.month - 1]}, ${date.year}`);
    }
    default:
      return fail("unknown_format");
  }
}

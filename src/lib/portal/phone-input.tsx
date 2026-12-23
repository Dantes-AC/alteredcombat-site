"use client";

import { useState } from "react";
import { formatPhoneInput, digitCount } from "./phone-format";

/** Mobile number box that formats as they type, paste, or autofill. */
export default function PhoneInput({ defaultValue, className }: { defaultValue?: string; className: string }) {
  const [value, setValue] = useState(formatPhoneInput(defaultValue ?? ""));
  return (
    <input
      className={className}
      name="phone"
      type="tel"
      inputMode="tel"
      autoComplete="tel"
      required
      placeholder="(555) 555-5555"
      value={value}
      onChange={(e) => {
        const next = e.target.value;
        const native = e.nativeEvent as InputEvent;
        const backspace = native.inputType === "deleteContentBackward";
        // A backspace that only removed a bracket, space, or dash also removes the digit before it.
        const onlyFormatting = backspace && next.length < value.length && digitCount(next) === digitCount(value);
        setValue(formatPhoneInput(next, onlyFormatting));
      }}
    />
  );
}

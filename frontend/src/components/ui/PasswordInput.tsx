"use client";

import { useState, type InputHTMLAttributes } from "react";
import { IconEye, IconEyeOff } from "@/components/ui/Icons";
import i18n from "@/lib/i18n";

export interface PasswordInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  hasError?: boolean;
}

export function getPasswordInputType(isVisible: boolean): "text" | "password" {
  return isVisible ? "text" : "password";
}

export function getPasswordToggleLabel(isVisible: boolean): string {
  return i18n.t(isVisible ? "auth.hidePassword" : "auth.showPassword");
}

export function togglePasswordVisibility(current: boolean): boolean {
  return !current;
}

/**
 * Ô nhập mật khẩu tái sử dụng có nút Hiện/Ẩn (icon mắt),
 * đồng bộ style hệ thống UI/UX hiện tại.
 */
export function PasswordInput({
  hasError = false,
  className = "",
  ...props
}: PasswordInputProps) {
  const [isVisible, setIsVisible] = useState(false);

  return (
    <div className="relative">
      <input
        {...props}
        type={getPasswordInputType(isVisible)}
        className={`h-11 w-full rounded-xl border bg-surface pl-3.5 pr-11 text-sm text-foreground placeholder:text-muted outline-hidden transition-colors focus:ring-2 ${
          hasError
            ? "border-red-500 focus:border-red-500 focus:ring-red-500/10"
            : "border-border-strong focus:border-focus focus:ring-focus"
        } ${className}`}
      />
      <button
        type="button"
        onClick={() => setIsVisible(togglePasswordVisibility)}
        aria-label={getPasswordToggleLabel(isVisible)}
        aria-pressed={isVisible}
        className="absolute right-1.5 top-1/2 inline-flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-muted outline-hidden transition-colors hover:bg-item-hover hover:text-foreground"
      >
        {isVisible ? (
          <IconEyeOff className="size-4" />
        ) : (
          <IconEye className="size-4" />
        )}
      </button>
    </div>
  );
}

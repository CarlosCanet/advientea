"use client";

import { CircleCheckIcon, InfoIcon, Loader2Icon, OctagonXIcon, TriangleAlertIcon } from "lucide-react";
import { Toaster as Sonner, type ToasterProps } from "sonner";

const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      className="toaster group"
      containerAriaLabel="Notificaciones"
      icons={{
        error: <OctagonXIcon className="size-4" />,
        info: <InfoIcon className="size-4" />,
        loading: <Loader2Icon className="size-4 animate-spin" />,
        success: <CircleCheckIcon className="size-4" />,
        warning: <TriangleAlertIcon className="size-4" />,
      }}
      style={
        {
          "--border-radius": "var(--radius)",
          "--normal-bg": "var(--popover)",
          "--normal-border": "var(--border)",
          "--normal-text": "var(--popover-foreground)",
          // richColors, in the theme's greens, red and honey instead of sonner's stock palette.
          "--error-bg": "color-mix(in oklab, var(--destructive) 7%, white)",
          "--error-border": "color-mix(in oklab, var(--destructive) 35%, white)",
          "--error-text": "var(--destructive)",
          "--info-bg": "var(--popover)",
          "--info-border": "var(--primary)",
          "--info-text": "var(--popover-foreground)",
          "--success-bg": "var(--card)",
          "--success-border": "var(--primary)",
          "--success-text": "var(--card-foreground)",
          "--warning-bg": "color-mix(in oklab, var(--honey) 45%, var(--popover))",
          "--warning-border": "var(--honey)",
          "--warning-text": "var(--honey-foreground)",
        } as React.CSSProperties
      }
      theme="light"
      toastOptions={{
        closeButtonAriaLabel: "Cerrar aviso",
      }}
      {...props}
    />
  );
};

export { Toaster };

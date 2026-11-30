import { ReactElement, ReactNode } from "react";
import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Img,
  Link,
  Preview,
  render,
  Section,
  Text,
} from "react-email";

import { EmailMessage } from "../email";
import { EMAIL_THEME } from "./theme";

interface EmailLayoutProps {
  children: ReactNode;
  /** The deployment the email's links point to; the logo is served from there. */
  origin: string;
  preview: string;
  username: string;
}

const GRIFFY_FONT_FACE = `@font-face {
  font-family: "Griffy";
  font-style: normal;
  font-weight: 400;
  src: url(https://fonts.gstatic.com/s/griffy/v23/FwZa7-ox2FQh9kfAT96F4s6jpQ.woff2) format("woff2");
}`;

export const paragraph = {
  color: EMAIL_THEME.foreground,
  fontSize: "16px",
  lineHeight: "24px",
  margin: "0 0 16px",
};

export const smallPrint = {
  color: EMAIL_THEME.mutedForeground,
  fontSize: "14px",
  lineHeight: "20px",
  margin: "0 0 12px",
};

export function EmailLayout({ children, origin, preview, username }: EmailLayoutProps) {
  // The logo is served by the same deployment that built the link, so a preview's email points at that preview,
  // whose Vercel protection hides it from the mail client: a missing logo there is expected.
  const logoUrl = `${origin}/LogoAdvientea.png`;

  return (
    <Html lang="es">
      <Head>
        {/* Not react-email's <Font>: it sets the family on every element, and Griffy is only for the wordmark. */}
        <style>{GRIFFY_FONT_FACE}</style>
      </Head>
      <Preview>{preview}</Preview>
      {/* <Body> defaults to lang="en" on its own wrapper, which would override the <Html> one. */}
      <Body
        lang="es"
        style={{ backgroundColor: EMAIL_THEME.background, fontFamily: EMAIL_THEME.font, margin: 0, padding: "32px 0" }}
      >
        <Container style={{ margin: "0 auto", maxWidth: "520px", padding: "0 16px" }}>
          <Section style={{ paddingBottom: "16px", textAlign: "center" }}>
            <Img alt="" height="64" src={logoUrl} style={{ display: "inline-block" }} width="64" />
            <Text
              style={{
                color: EMAIL_THEME.foreground,
                fontFamily: EMAIL_THEME.displayFont,
                fontSize: "32px",
                lineHeight: "40px",
                margin: "8px 0 0",
              }}
            >
              Advienté
            </Text>
          </Section>

          <Section
            style={{
              backgroundColor: EMAIL_THEME.card,
              border: `1px solid ${EMAIL_THEME.cardBorder}`,
              borderRadius: "16px",
              padding: "32px 28px",
            }}
          >
            <Heading
              as="h1"
              style={{ color: EMAIL_THEME.foreground, fontSize: "24px", lineHeight: "32px", margin: "0 0 16px" }}
            >
              ¡Hola, {username}!
            </Heading>
            {children}
          </Section>

          <Text style={{ ...smallPrint, margin: "16px 0 0", textAlign: "center" }}>
            No respondas a este correo. Si necesitas ayuda, habla con quien gestione el calendario este año.
          </Text>
          <Text style={{ ...smallPrint, margin: "8px 0 0", textAlign: "center" }}>Advienté</Text>
        </Container>
      </Body>
    </Html>
  );
}

export function EmailButton({ children, href }: { children: ReactNode; href: string }) {
  return (
    <Section style={{ padding: "8px 0 24px", textAlign: "center" }}>
      <Button
        href={href}
        style={{
          backgroundColor: EMAIL_THEME.primary,
          borderRadius: "10px",
          color: EMAIL_THEME.primaryForeground,
          fontSize: "16px",
          fontWeight: 600,
          padding: "14px 28px",
          textDecoration: "none",
        }}
      >
        {children}
      </Button>
    </Section>
  );
}

export function EmailLink({ href }: { href: string }) {
  return (
    <Link href={href} style={{ color: EMAIL_THEME.foreground, textDecoration: "underline", wordBreak: "break-all" }}>
      {href}
    </Link>
  );
}

/** The button's address for mail clients that drop it. Its token makes it long, so it goes last, small and muted. */
export function EmailFallbackLink({ href }: { href: string }) {
  return (
    <Text style={{ ...smallPrint, fontSize: "12px", lineHeight: "16px", margin: 0 }}>
      Si el botón no funciona, copia esta dirección en el navegador:{" "}
      <Link
        href={href}
        style={{ color: EMAIL_THEME.mutedForeground, textDecoration: "underline", wordBreak: "break-all" }}
      >
        {href}
      </Link>
    </Text>
  );
}

export function EmailSeparator() {
  // <Hr> draws its line with its own border-top, so the colour goes there.
  return <Hr style={{ borderTop: `1px solid ${EMAIL_THEME.border}`, margin: "24px 0" }} />;
}

export async function toEmailMessage(emailComponent: ReactElement, subject: string): Promise<Omit<EmailMessage, "to">> {
  return {
    html: await render(emailComponent),
    subject,
    // html-to-text upper-cases headings by default, which turns the greeting into shouting in the plain-text part.
    text: await render(emailComponent, {
      htmlToTextOptions: { selectors: [{ options: { uppercase: false }, selector: "h1" }] },
      plainText: true,
    }),
  };
}

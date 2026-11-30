import { Text } from "react-email";

import { EmailMessage } from "../email";
import {
  EmailButton,
  EmailFallbackLink,
  EmailLayout,
  EmailSeparator,
  paragraph,
  smallPrint,
  toEmailMessage,
} from "./email-layout";

interface EmailVerificationEmailProps {
  url: string;
  username: string;
}

export function EmailVerificationEmail({ url, username }: EmailVerificationEmailProps) {
  return (
    <EmailLayout
      origin={new URL(url).origin}
      preview="Confirma tu email para entrar en Advienté. El enlace caduca en una hora."
      username={username}
    >
      <Text style={paragraph}>Gracias por apuntarte a Advienté.</Text>
      <Text style={paragraph}>
        ¿No has sido tú? Alguien ha escrito tu email al registrarse. No pulses el botón: sin confirmar, esa cuenta no se
        puede usar.
      </Text>
      <Text style={paragraph}>Si has sido tú, pulsa el botón para confirmar que este email es tuyo:</Text>
      <EmailButton href={url}>Confirmar mi email</EmailButton>
      <Text style={smallPrint}>
        El enlace caduca en una hora. Si caduca, inicia sesión con tu email y tu contraseña y te enviaremos otro.
      </Text>
      <EmailSeparator />
      <EmailFallbackLink href={url} />
    </EmailLayout>
  );
}

export async function toEmailVerificationEmail({
  url,
  username,
}: EmailVerificationEmailProps): Promise<Omit<EmailMessage, "to">> {
  return toEmailMessage(<EmailVerificationEmail url={url} username={username} />, "Confirma tu email en Advienté");
}

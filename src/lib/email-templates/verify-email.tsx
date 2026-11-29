import { Text } from "react-email";

import { EmailMessage } from "../email";
import {
  EmailButton,
  EmailLayout,
  EmailLink,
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
      <Text style={paragraph}>
        Gracias por apuntarte a Advienté. Si has sido tú, pulsa el botón para confirmar que este email es tuyo:
      </Text>
      <EmailButton href={url}>Confirmar mi email</EmailButton>
      <Text style={smallPrint}>
        El enlace caduca en una hora. Si caduca, inicia sesión con tu email y tu contraseña y te enviaremos otro.
      </Text>
      <Text style={smallPrint}>
        Si el botón no funciona, copia esta dirección en el navegador:
        <br />
        <EmailLink href={url} />
      </Text>
      <EmailSeparator />
      <Text style={{ ...smallPrint, margin: 0 }}>
        ¿No has sido tú? Alguien ha escrito tu email al registrarse. No pulses el botón: sin confirmar, esa cuenta no se
        puede usar.
      </Text>
    </EmailLayout>
  );
}

export async function toEmailVerificationEmail({
  url,
  username,
}: EmailVerificationEmailProps): Promise<Omit<EmailMessage, "to">> {
  return toEmailMessage(<EmailVerificationEmail url={url} username={username} />, "Confirma tu email en Advienté");
}

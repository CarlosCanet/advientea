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

interface ResetPasswordEmailProps {
  url: string;
  username: string;
}

export function ResetPasswordEmail({ url, username }: ResetPasswordEmailProps) {
  return (
    <EmailLayout
      origin={new URL(url).origin}
      preview="Elige una contraseña nueva para Advienté. El enlace caduca en una hora."
      username={username}
    >
      <Text style={paragraph}>Nos has pedido cambiar la contraseña de tu cuenta de Advienté.</Text>
      <Text style={paragraph}>
        ¿No has sido tú? No te preocupes: tu contraseña no cambia y puedes borrar este correo tranquilamen
        <i>Té</i>.
      </Text>
      <Text style={paragraph}>Si has sido tú, pulsa el botón para elegir una nueva:</Text>
      <EmailButton href={url}>Elegir contraseña nueva</EmailButton>
      <Text style={smallPrint}>El enlace caduca en una hora y solo sirve una vez.</Text>
      <EmailSeparator />
      <EmailFallbackLink href={url} />
    </EmailLayout>
  );
}

export async function toResetPasswordEmail({
  url,
  username,
}: ResetPasswordEmailProps): Promise<Omit<EmailMessage, "to">> {
  return toEmailMessage(<ResetPasswordEmail url={url} username={username} />, "Recuperar tu contraseña de Advienté");
}

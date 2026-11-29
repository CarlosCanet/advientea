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
      <Text style={paragraph}>
        Nos has pedido cambiar la contraseña de tu cuenta de Advienté. Pulsa el botón para elegir una nueva:
      </Text>
      <EmailButton href={url}>Elegir contraseña nueva</EmailButton>
      <Text style={smallPrint}>El enlace caduca en una hora y solo sirve una vez.</Text>
      <Text style={smallPrint}>
        Si el botón no funciona, copia esta dirección en el navegador:
        <br />
        <EmailLink href={url} />
      </Text>
      <EmailSeparator />
      <Text style={{ ...smallPrint, margin: 0 }}>
        ¿No has sido tú? No te preocupes: tu contraseña no cambia y puedes borrar este correo tranquilamen
        <i>Té</i>.
      </Text>
    </EmailLayout>
  );
}

export async function toResetPasswordEmail({
  url,
  username,
}: ResetPasswordEmailProps): Promise<Omit<EmailMessage, "to">> {
  return toEmailMessage(<ResetPasswordEmail url={url} username={username} />, "Recuperar tu contraseña de Advienté");
}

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

interface ExistingAccountEmailProps {
  appUrl: string;
  username: string;
}

export function ExistingAccountEmail({ appUrl, username }: ExistingAccountEmailProps) {
  return (
    <EmailLayout
      origin={new URL(appUrl).origin}
      preview="Alguien ha intentado crear otra cuenta con tu email."
      username={username}
    >
      <Text style={paragraph}>
        Alguien, seguramente tú, ha intentado crear una cuenta en Advienté con este email, pero ya tienes una.
      </Text>
      <EmailButton href={`${appUrl}/sign-in`}>Iniciar sesión</EmailButton>
      <Text style={smallPrint}>
        Si no recuerdas la contraseña, pide un enlace para elegir una nueva:
        <br />
        <EmailLink href={`${appUrl}/reset-password`} />
      </Text>
      <EmailSeparator />
      <Text style={{ ...smallPrint, margin: 0 }}>
        ¿No has sido tú? No tienes que hacer nada: tu cuenta y tu contraseña siguen igual.
      </Text>
    </EmailLayout>
  );
}

export async function toExistingAccountEmail({
  appUrl,
  username,
}: ExistingAccountEmailProps): Promise<Omit<EmailMessage, "to">> {
  return toEmailMessage(
    <ExistingAccountEmail appUrl={appUrl} username={username} />,
    "Ya tienes una cuenta en Advienté",
  );
}

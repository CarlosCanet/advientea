// Email clients cannot read the app's CSS variables, so the tokens of src/app/globals.css live here again as hex;
// change both together. Like the app, text and links are foreground and the button is primary: brand is a fill only.
export const EMAIL_THEME = {
  background: "#9fd7a2",
  border: "#9fd7a2",
  // The page background is the border token's colour too, so the card's outline takes the next lighter green.
  card: "#c9e8ca",
  cardBorder: "#b2ddb5",
  displayFont: "Griffy, Georgia, 'Times New Roman', serif",
  font: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif",
  foreground: "#203c25",
  mutedForeground: "#4d564c",
  primary: "#55724e",
  primaryForeground: "#ffffff",
} as const;

interface Window {
  turnstile?: {
    render: (container: HTMLElement, options: {
      sitekey: string;
      theme?: "light" | "dark" | "auto";
      language?: "en" | "ru";
      callback?: (token: string) => void;
      "expired-callback"?: () => void;
    }) => string;
  };
}

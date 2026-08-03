interface Window {
  turnstile?: {
    render: (container: HTMLElement, options: {
      sitekey: string;
      theme?: "light" | "dark" | "auto";
      callback?: (token: string) => void;
      "expired-callback"?: () => void;
    }) => string;
  };
}

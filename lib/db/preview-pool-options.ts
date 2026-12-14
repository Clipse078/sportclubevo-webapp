// Opt-in for a single isolated Preview. All other environments keep pg defaults.
export function previewPoolOptions(environment: string | undefined, trial: string | undefined) {
  return environment === "preview" && trial === "five" ? { max: 5 } : {};
}

declare module "react-dom/client" {
  export interface Root {
    render(children: import("react").ReactNode): void;
    unmount(): void;
  }

  export function createRoot(
    container: Element | DocumentFragment,
  ): Root;
}

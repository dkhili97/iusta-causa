import { Component, type ReactNode } from 'react';

interface Props { children: ReactNode; fallback: (retry: () => void) => ReactNode; onError: (e: unknown) => void }

/** Un écran en panne n'emporte pas l'application : le défaut est noté et le reste continue. */
export class Boundary extends Component<Props, { broken: boolean }> {
  override state = { broken: false };
  static getDerivedStateFromError(): { broken: boolean } {
    return { broken: true };
  }
  override componentDidCatch(e: unknown): void {
    this.props.onError(e);
  }
  override render(): ReactNode {
    return this.state.broken ? this.props.fallback(() => this.setState({ broken: false })) : this.props.children;
  }
}

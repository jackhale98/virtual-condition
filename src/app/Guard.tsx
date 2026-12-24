import { Component, type ReactNode } from 'react'

type Props = {
  children: ReactNode
  /** What to show in its place, with what went wrong. */
  instead: (message: string) => ReactNode
  /** Tries again as soon as this changes, such as the size of a sheet. */
  watch?: unknown
}

/** Catches whatever goes wrong inside it, so that one mistake never leaves an empty page. */
export class Guard extends Component<Props, { broken: string | undefined }> {
  override state: { broken: string | undefined } = { broken: undefined }

  static getDerivedStateFromError(error: unknown): { broken: string } {
    return { broken: error instanceof Error ? error.message : String(error) }
  }

  override componentDidUpdate(before: Props): void {
    if (this.state.broken !== undefined && before.watch !== this.props.watch) this.setState({ broken: undefined })
  }

  override render(): ReactNode {
    const { broken } = this.state
    return broken === undefined ? this.props.children : this.props.instead(broken)
  }
}

/** A whole page that could not be shown. */
export function Broken({ message, report }: { message: string; report: string }) {
  return (
    <main className="broken">
      <div>
        <h1>This page did not open</h1>
        <p>This is our fault, not yours. Your drawings and results are safe.</p>
        <p><small>{message}</small></p>
        <p>
          <button type="button" className="paper-button" onClick={() => { location.reload() }}>Try again</button>
          <a className="paper-button" href={report} target="_blank" rel="noreferrer">Tell us about it</a>
          <a href="./">All puzzles</a>
        </p>
      </div>
    </main>
  )
}

export function Logo({ size = 28 }: { size?: number }) {
  return <img src="/favicon.svg" alt="" width={size} height={size} className="shrink-0" />
}

export const APP_NAME = 'Content Calendar Visualizer'

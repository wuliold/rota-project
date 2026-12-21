export function AppBackdrop({ image }: { image?: string }) {
  return (
    <div className="app-backdrop" aria-hidden>
      {image ? (
        <>
          <div className="app-backdrop-image" style={{ backgroundImage: `url("${image}")` }} />
          <div className="app-backdrop-shade" />
        </>
      ) : null}
      <div className="app-backdrop-glow" style={{ opacity: image ? 0.5 : 1 }} />
    </div>
  );
}

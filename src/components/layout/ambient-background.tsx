
// Fondo de luces suaves (azul y celeste YPF) que le da profundidad al vidrio.
// Adaptado de la idea de "Aurora" de React Bits (MIT), hecho con Motion.
// Luces quietas: el vidrio no se recalcula en cada frame (más fluido en celulares).


// Opacidades máximas calculadas para que el texto sobre vidrio siga en AA.
const ORBS = [
  { color: "rgb(0 99 190 / 0.7)", size: "60vmax", top: "-22vmax", left: "-15vmax" },
  { color: "rgb(4 81 221 / 0.55)", size: "38vmax", top: "-18vmax", left: "45vw" },
  { color: "rgb(0 99 190 / 0.7)", size: "46vmax", top: "22vh", left: "24vw", core: true },
  { color: "rgb(125 202 232 / 0.3)", size: "40vmax", top: "45vh", left: "68vw" },
  { color: "rgb(4 81 221 / 0.45)", size: "50vmax", top: "72vh", left: "-12vw" },
];

export function AmbientBackground() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-canvas">
      {ORBS.map((o, i) => (
        <div
          key={i}
          className="absolute rounded-full"
          style={{
            width: o.size,
            height: o.size,
            top: o.top,
            left: o.left,
            background:
              "core" in o
                ? `radial-gradient(circle, ${o.color} 0%, ${o.color} 22%, transparent 68%)`
                : `radial-gradient(closest-side, ${o.color}, transparent)`,
            filter: "core" in o ? "blur(24px)" : "blur(40px)",
          }}
        />
      ))}
      {/* Viñeta: oscurece los bordes para que el texto siempre tenga buen contraste */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_30%,rgb(10_18_32/0.5)_100%)]" />
    </div>
  );
}

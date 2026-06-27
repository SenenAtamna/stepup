export default function Slide10CTA() {
  return (
    <div dir="rtl" className="relative w-screen h-screen overflow-hidden font-display" style={{ background: "#0F1B35" }}>
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 80% 70% at 50% 50%, #1a2c50 0%, #0F1B35 65%)",
        }}
      />
      <div
        className="absolute top-0 left-0 right-0 h-[2px]"
        style={{ background: "linear-gradient(270deg, transparent, #E8A945, transparent)" }}
      />
      <div
        className="absolute bottom-0 left-0 right-0 h-[2px]"
        style={{ background: "linear-gradient(270deg, transparent, #E8A945, transparent)" }}
      />
      <div
        className="absolute inset-0 flex items-center justify-center"
        style={{ opacity: 0.04 }}
      >
        <div
          className="font-black"
          style={{ color: "#EEF2FF", fontSize: "40vw", lineHeight: 1, letterSpacing: "-0.05em" }}
        >
          S
        </div>
      </div>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-[10vw]">
        <div
          className="inline-block px-[2vw] py-[0.8vh] rounded-full font-bold mb-[4vh]"
          style={{ background: "#E8A945", color: "#0F1B35", fontSize: "2vw" }}
        >
          Join the Beta — Free Today
        </div>
        <h2
          className="font-black text-text tracking-tight leading-tight mb-[3vh]"
          style={{ fontSize: "7vw", textWrap: "balance" }}
        >
          הצטרפו ל-StepUp
        </h2>
        <p
          className="text-muted mb-[5vh]"
          style={{ fontSize: "3vw", maxWidth: "55vw", textWrap: "pretty" }}
        >
          Give your therapists their time back. Start logging sessions, generating reports, and tracking patient progress — at no cost.
        </p>
        <div className="flex gap-[4vw] items-center">
          <div
            className="rounded-[1vw] px-[3vw] py-[1.5vh] text-right"
            style={{ background: "#162240" }}
          >
            <div
              className="text-muted mb-[0.5vh]"
              style={{ fontSize: "2.2vw" }}
            >
              Contact us
            </div>
            <div
              className="font-bold text-text"
              style={{ fontSize: "3vw" }}
            >
              hello@stepup.app
            </div>
          </div>
          <div
            className="h-[6vh] w-[1px]"
            style={{ background: "#1e3060" }}
          />
          <div
            className="rounded-[1vw] px-[3vw] py-[1.5vh] text-right"
            style={{ background: "#162240" }}
          >
            <div
              className="text-muted mb-[0.5vh]"
              style={{ fontSize: "2.2vw" }}
            >
              Web app
            </div>
            <div
              className="font-bold"
              style={{ color: "#E8A945", fontSize: "3vw" }}
            >
              stepup.app
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

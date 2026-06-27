export default function Slide01Cover() {
  return (
    <div dir="rtl" className="relative w-screen h-screen overflow-hidden bg-bg font-display">
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 70% 60% at 20% 50%, #1a3060 0%, #0F1B35 60%)",
        }}
      />
      <div
        className="absolute left-0 top-0 bottom-0 w-[45vw] opacity-10"
        style={{
          background:
            "linear-gradient(225deg, #E8A945 0%, transparent 60%)",
        }}
      />
      <div
        className="absolute bottom-0 left-0 right-0 h-[2px] opacity-40"
        style={{ background: "linear-gradient(270deg, transparent, #E8A945, transparent)" }}
      />
      <div className="absolute inset-0 flex flex-col justify-center px-[8vw] text-right">
        <div className="mb-[3vh]">
          <div
            className="inline-block px-[1.5vw] py-[0.5vh] rounded-full text-bg font-bold tracking-widest uppercase"
            style={{ background: "#E8A945", fontSize: "1.8vw" }}
          >
            StepUp
          </div>
        </div>
        <h1
          className="font-black tracking-tight leading-none text-text"
          style={{ fontSize: "8vw", textWrap: "balance" }}
        >
          ניהול קליני
          <br />
          <span style={{ color: "#E8A945" }}>חכם ומהיר</span>
        </h1>
        <p
          className="mt-[3vh] text-muted font-normal"
          style={{ fontSize: "3vw", maxWidth: "50vw", textWrap: "pretty" }}
        >
          The clinical management platform built for paramedical teams
        </p>
        <div
          className="mt-[5vh] h-[2px] w-[12vw] rounded-full"
          style={{ background: "#3ECFAA" }}
        />
        <p
          className="mt-[2vh] text-muted"
          style={{ fontSize: "2.2vw" }}
        >
          Speech · Occupational · Physical Therapy
        </p>
      </div>
      <div
        className="absolute top-[4vh] left-[4vw]"
        style={{ color: "#EEF2FF", fontSize: "18vw", lineHeight: 1, opacity: 0.04, fontWeight: 900 }}
      >
        S
      </div>
    </div>
  );
}

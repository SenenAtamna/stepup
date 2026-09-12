export default function Slide03Solution() {
  return (
    <div dir="rtl" className="relative w-screen h-screen overflow-hidden font-display" style={{ background: "#E8A945" }}>
      <div
        className="absolute inset-0"
        style={{
          background:
            "linear-gradient(225deg, #E8A945 0%, #d4903a 100%)",
        }}
      />
      <div
        className="absolute top-0 left-0 w-[40vw] h-full opacity-10"
        style={{
          background: "radial-gradient(ellipse at top left, #fff 0%, transparent 60%)",
        }}
      />
      <div
        className="absolute bottom-[8vh] left-[8vw]"
        style={{ color: "#0F1B35", fontSize: "20vw", fontWeight: 900, lineHeight: 1, opacity: 0.08 }}
      >
        S
      </div>
      <div className="absolute inset-0 flex flex-col justify-center px-[8vw] text-right">
        <div
          className="font-bold tracking-widest uppercase mb-[3vh]"
          style={{ color: "#0F1B35", opacity: 0.6, fontSize: "2vw" }}
        >
          Solution
        </div>
        <h2
          className="font-black leading-tight tracking-tight mb-[4vh]"
          style={{ color: "#0F1B35", fontSize: "7vw", textWrap: "balance" }}
        >
          הכירו את
          <br />
          StepUp
        </h2>
        <p
          className="font-bold mb-[5vh]"
          style={{ color: "#0F1B35", fontSize: "3.5vw", maxWidth: "55vw", textWrap: "pretty" }}
        >
          A clinical platform where therapists log sessions in minutes,
          Smart tools write the reports, and progress tracks itself.
        </p>
        <div className="flex gap-[3vw] flex-row-reverse justify-end">
          <div
            className="flex items-center gap-[1vw] px-[2vw] py-[1.2vh] rounded-full font-bold"
            style={{ background: "#0F1B35", color: "#E8A945", fontSize: "2.5vw" }}
          >
            <span style={{ color: "#EEF2FF" }}>&#10003;</span>
            Session Logging
          </div>
          <div
            className="flex items-center gap-[1vw] px-[2vw] py-[1.2vh] rounded-full font-bold"
            style={{ background: "#0F1B35", color: "#3ECFAA", fontSize: "2.5vw" }}
          >
            <span style={{ color: "#EEF2FF" }}>&#10003;</span>
            Smart Reports
          </div>
          <div
            className="flex items-center gap-[1vw] px-[2vw] py-[1.2vh] rounded-full font-bold"
            style={{ background: "#0F1B35", color: "#5B8DEF", fontSize: "2.5vw" }}
          >
            <span style={{ color: "#EEF2FF" }}>&#10003;</span>
            Progress Tracking
          </div>
        </div>
      </div>
    </div>
  );
}

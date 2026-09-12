export default function Slide05AIReports() {
  return (
    <div dir="rtl" className="relative w-screen h-screen overflow-hidden bg-bg font-display">
      <div
        className="absolute inset-0"
        style={{
          background:
            "linear-gradient(160deg, #0F1B35 60%, #0e1e30 100%)",
        }}
      />
      <div
        className="absolute top-0 left-0 right-0 h-[2px]"
        style={{ background: "linear-gradient(270deg, #3ECFAA, transparent 50%)" }}
      />
      <div className="absolute inset-0 flex flex-col px-[8vw] pt-[8vh] pb-[6vh]">
        <div className="flex items-center gap-[1.5vw] mb-[3vh] flex-row-reverse justify-end">
          <span
            className="font-bold tracking-widest uppercase"
            style={{ color: "#3ECFAA", fontSize: "2vw" }}
          >
            Feature 02
          </span>
          <div
            className="h-[0.5vh] w-[4vw] rounded-full"
            style={{ background: "#3ECFAA" }}
          />
        </div>
        <div className="flex items-start gap-[5vw] flex-1">
          <div
            className="flex-1 h-[70vh] rounded-[2vw] p-[3vh_2.5vw] flex flex-col gap-[2vh]"
            style={{ background: "#162240" }}
          >
            <div className="flex items-center gap-[1.5vw] flex-row-reverse justify-end">
              <div
                className="font-bold text-text"
                style={{ fontSize: "2.8vw" }}
              >
                Progress Report — Yosef B.
              </div>
              <div
                className="w-[3vw] h-[3vw] rounded-full flex items-center justify-center font-black shrink-0"
                style={{ background: "#3ECFAA", color: "#0F1B35", fontSize: "1.8vw" }}
              >
                Smart
              </div>
            </div>
            <div
              className="h-[1px] w-full"
              style={{ background: "#1e3060" }}
            />
            <div
              className="rounded-[1vw] p-[2vh_2vw] text-right"
              style={{ background: "#1d2f58" }}
            >
              <div style={{ color: "#3ECFAA", fontSize: "2.2vw", fontWeight: 700 }}>Period</div>
              <div className="text-text" style={{ fontSize: "2.6vw" }}>May – June 2026 · 12 sessions</div>
            </div>
            <div
              className="rounded-[1vw] p-[2vh_2vw] flex-1 text-right"
              style={{ background: "#1d2f58" }}
            >
              <div style={{ color: "#3ECFAA", fontSize: "2.2vw", fontWeight: 700 }}>Summary</div>
              <div className="text-text mt-[1vh]" style={{ fontSize: "2.5vw", lineHeight: 1.5 }}>
                Yosef demonstrated consistent progress in articulation of /r/ sounds. Vocabulary acquisition improved by approximately 20% relative to baseline. Cooperation and engagement remained high throughout the period.
              </div>
            </div>
            <div
              className="rounded-[1vw] p-[2vh_2vw] text-right"
              style={{ background: "#1d2f58" }}
            >
              <div style={{ color: "#3ECFAA", fontSize: "2.2vw", fontWeight: 700 }}>Recommendation</div>
              <div className="text-text" style={{ fontSize: "2.5vw" }}>Continue weekly sessions. Introduce sentence-level exercises.</div>
            </div>
          </div>
          <div className="flex flex-col justify-center text-right" style={{ width: "45vw" }}>
            <h2
              className="font-black text-text tracking-tight leading-tight mb-[3vh]"
              style={{ fontSize: "5vw", textWrap: "balance" }}
            >
              דוחות חכמים
              <br />
              <span style={{ color: "#3ECFAA" }}>נכתבים לבד</span>
            </h2>
            <p
              className="text-muted mb-[4vh]"
              style={{ fontSize: "3vw", textWrap: "pretty" }}
            >
              From session logs to a full professional progress report — automatically.
            </p>
            <div className="flex flex-col gap-[2vh]">
              <div className="flex items-start gap-[1.5vw] flex-row-reverse justify-end">
                <span className="text-text" style={{ fontSize: "2.8vw" }}>
                  Smart tools draft the report from session data
                </span>
                <div
                  className="mt-[0.4vh] w-[1.2vw] h-[1.2vw] rounded-full shrink-0"
                  style={{ background: "#3ECFAA" }}
                />
              </div>
              <div className="flex items-start gap-[1.5vw] flex-row-reverse justify-end">
                <span className="text-text" style={{ fontSize: "2.8vw" }}>
                  Therapist reviews and approves
                </span>
                <div
                  className="mt-[0.4vh] w-[1.2vw] h-[1.2vw] rounded-full shrink-0"
                  style={{ background: "#3ECFAA" }}
                />
              </div>
              <div className="flex items-start gap-[1.5vw] flex-row-reverse justify-end">
                <span className="text-text" style={{ fontSize: "2.8vw" }}>
                  Ready to send to parents or referrals
                </span>
                <div
                  className="mt-[0.4vh] w-[1.2vw] h-[1.2vw] rounded-full shrink-0"
                  style={{ background: "#3ECFAA" }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

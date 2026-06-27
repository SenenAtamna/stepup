export default function Slide06Progress() {
  return (
    <div dir="rtl" className="relative w-screen h-screen overflow-hidden bg-bg font-display">
      <div
        className="absolute inset-0"
        style={{
          background:
            "linear-gradient(160deg, #0F1B35 60%, #121a38 100%)",
        }}
      />
      <div
        className="absolute top-0 left-0 right-0 h-[2px]"
        style={{ background: "linear-gradient(270deg, #5B8DEF, transparent 50%)" }}
      />
      <div className="absolute inset-0 flex items-center px-[8vw] gap-[5vw]">
        <div className="flex-1 flex flex-col text-right">
          <div className="flex items-center gap-[1.5vw] mb-[3vh] flex-row-reverse justify-end">
            <span
              className="font-bold tracking-widest uppercase"
              style={{ color: "#5B8DEF", fontSize: "2vw" }}
            >
              Feature 03
            </span>
            <div
              className="h-[0.5vh] w-[4vw] rounded-full"
              style={{ background: "#5B8DEF" }}
            />
          </div>
          <h2
            className="font-black text-text tracking-tight leading-tight mb-[3vh]"
            style={{ fontSize: "5vw", textWrap: "balance" }}
          >
            מעקב התקדמות
            <br />
            <span style={{ color: "#5B8DEF" }}>בזמן אמת</span>
          </h2>
          <p
            className="text-muted mb-[4vh]"
            style={{ fontSize: "3vw", textWrap: "pretty" }}
          >
            Every patient's goals tracked across every session — automatically updated, always visible.
          </p>
          <div className="flex flex-col gap-[2vh]">
            <div className="flex items-start gap-[1.5vw] flex-row-reverse justify-end">
              <span className="text-text" style={{ fontSize: "2.8vw" }}>
                Visual progress per goal area
              </span>
              <div
                className="mt-[0.4vh] w-[1.2vw] h-[1.2vw] rounded-full shrink-0"
                style={{ background: "#5B8DEF" }}
              />
            </div>
            <div className="flex items-start gap-[1.5vw] flex-row-reverse justify-end">
              <span className="text-text" style={{ fontSize: "2.8vw" }}>
                Clinic manager sees all patients at a glance
              </span>
              <div
                className="mt-[0.4vh] w-[1.2vw] h-[1.2vw] rounded-full shrink-0"
                style={{ background: "#5B8DEF" }}
              />
            </div>
            <div className="flex items-start gap-[1.5vw] flex-row-reverse justify-end">
              <span className="text-text" style={{ fontSize: "2.8vw" }}>
                Shareable with parents and referrers
              </span>
              <div
                className="mt-[0.4vh] w-[1.2vw] h-[1.2vw] rounded-full shrink-0"
                style={{ background: "#5B8DEF" }}
              />
            </div>
          </div>
        </div>
        <div
          className="w-[42vw] h-[70vh] rounded-[2vw] p-[3.5vh_3vw] flex flex-col gap-[2.5vh]"
          style={{ background: "#162240" }}
        >
          <div
            className="font-bold text-text border-b pb-[2vh] text-right"
            style={{ fontSize: "2.8vw", borderColor: "#1e3060" }}
          >
            מטופלים פעילים — מעקב התקדמות
          </div>
          <div className="flex flex-col gap-[2vh] flex-1 justify-center">
            <div>
              <div className="flex justify-between mb-[0.8vh] flex-row-reverse">
                <span className="text-text font-bold" style={{ fontSize: "2.5vw" }}>Yosef B. — Articulation</span>
                <span style={{ color: "#3ECFAA", fontSize: "2.5vw", fontWeight: 700 }}>84%</span>
              </div>
              <div className="w-full h-[1.2vh] rounded-full" style={{ background: "#1d2f58" }}>
                <div className="h-full rounded-full" style={{ width: "84%", background: "#3ECFAA" }} />
              </div>
            </div>
            <div>
              <div className="flex justify-between mb-[0.8vh] flex-row-reverse">
                <span className="text-text font-bold" style={{ fontSize: "2.5vw" }}>Maya R. — Fine Motor</span>
                <span style={{ color: "#E8A945", fontSize: "2.5vw", fontWeight: 700 }}>61%</span>
              </div>
              <div className="w-full h-[1.2vh] rounded-full" style={{ background: "#1d2f58" }}>
                <div className="h-full rounded-full" style={{ width: "61%", background: "#E8A945" }} />
              </div>
            </div>
            <div>
              <div className="flex justify-between mb-[0.8vh] flex-row-reverse">
                <span className="text-text font-bold" style={{ fontSize: "2.5vw" }}>David K. — Mobility</span>
                <span style={{ color: "#5B8DEF", fontSize: "2.5vw", fontWeight: 700 }}>73%</span>
              </div>
              <div className="w-full h-[1.2vh] rounded-full" style={{ background: "#1d2f58" }}>
                <div className="h-full rounded-full" style={{ width: "73%", background: "#5B8DEF" }} />
              </div>
            </div>
            <div>
              <div className="flex justify-between mb-[0.8vh] flex-row-reverse">
                <span className="text-text font-bold" style={{ fontSize: "2.5vw" }}>Tamar L. — Language</span>
                <span style={{ color: "#3ECFAA", fontSize: "2.5vw", fontWeight: 700 }}>90%</span>
              </div>
              <div className="w-full h-[1.2vh] rounded-full" style={{ background: "#1d2f58" }}>
                <div className="h-full rounded-full" style={{ width: "90%", background: "#3ECFAA" }} />
              </div>
            </div>
          </div>
          <div
            className="rounded-[1vw] p-[1.8vh_2vw] text-center"
            style={{ background: "#1d2f58" }}
          >
            <span style={{ color: "#8BA0C8", fontSize: "2.2vw" }}>Updated automatically after every session</span>
          </div>
        </div>
      </div>
    </div>
  );
}

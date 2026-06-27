export default function Slide04Sessions() {
  return (
    <div dir="rtl" className="relative w-screen h-screen overflow-hidden bg-bg font-display">
      <div
        className="absolute inset-0"
        style={{
          background:
            "linear-gradient(160deg, #0F1B35 60%, #101e3a 100%)",
        }}
      />
      <div
        className="absolute top-0 left-0 right-0 h-[2px]"
        style={{ background: "linear-gradient(270deg, #E8A945, transparent 50%)" }}
      />
      <div className="absolute inset-0 flex items-center px-[8vw] gap-[5vw]">
        <div
          className="w-[38vw] h-[65vh] rounded-[2vw] flex flex-col p-[3vh_2.5vw] gap-[2vh]"
          style={{ background: "#162240" }}
        >
          <div
            className="font-bold text-text border-b pb-[2vh] text-right"
            style={{ fontSize: "2.8vw", borderColor: "#1e3060" }}
          >
            &#x22BB; Session Log — Yosef B.
          </div>
          <div className="flex flex-col gap-[1.5vh] flex-1">
            <div
              className="rounded-[1vw] p-[1.8vh_2vw] text-right"
              style={{ background: "#1d2f58" }}
            >
              <div style={{ color: "#8BA0C8", fontSize: "2.2vw" }}>Therapy type</div>
              <div className="font-bold text-text" style={{ fontSize: "2.8vw" }}>Speech Therapy</div>
            </div>
            <div
              className="rounded-[1vw] p-[1.8vh_2vw] text-right"
              style={{ background: "#1d2f58" }}
            >
              <div style={{ color: "#8BA0C8", fontSize: "2.2vw" }}>Duration</div>
              <div className="font-bold text-text" style={{ fontSize: "2.8vw" }}>45 min</div>
            </div>
            <div
              className="rounded-[1vw] p-[1.8vh_2vw] text-right"
              style={{ background: "#1d2f58" }}
            >
              <div style={{ color: "#8BA0C8", fontSize: "2.2vw" }}>Goals worked on</div>
              <div className="font-bold text-text" style={{ fontSize: "2.8vw" }}>Articulation · Vocabulary</div>
            </div>
            <div
              className="rounded-[1vw] p-[1.8vh_2vw] flex-1 text-right"
              style={{ background: "#1d2f58" }}
            >
              <div style={{ color: "#8BA0C8", fontSize: "2.2vw" }}>Notes</div>
              <div className="text-text" style={{ fontSize: "2.6vw" }}>Good cooperation. Improved /r/ sound production significantly.</div>
            </div>
          </div>
        </div>
        <div className="flex-1 text-right">
          <div className="flex items-center gap-[1.5vw] mb-[3vh] flex-row-reverse justify-end">
            <span
              className="font-bold tracking-widest uppercase"
              style={{ color: "#E8A945", fontSize: "2vw" }}
            >
              Feature 01
            </span>
            <div
              className="h-[0.5vh] w-[4vw] rounded-full"
              style={{ background: "#E8A945" }}
            />
          </div>
          <h2
            className="font-black text-text tracking-tight leading-tight mb-[3vh]"
            style={{ fontSize: "5vw", textWrap: "balance" }}
          >
            תיעוד טיפולים
            <br />
            <span style={{ color: "#E8A945" }}>מהיר ופשוט</span>
          </h2>
          <p
            className="text-muted mb-[4vh]"
            style={{ fontSize: "3vw", maxWidth: "38vw", textWrap: "pretty" }}
          >
            Log a full session — goals, activities, and therapist notes — in under two minutes.
          </p>
          <div className="flex flex-col gap-[2vh]">
            <div className="flex items-start gap-[1.5vw] flex-row-reverse justify-end">
              <span
                className="text-text"
                style={{ fontSize: "2.8vw" }}
              >
                Structured forms per therapy type
              </span>
              <div
                className="mt-[0.4vh] w-[1.2vw] h-[1.2vw] rounded-full shrink-0"
                style={{ background: "#E8A945" }}
              />
            </div>
            <div className="flex items-start gap-[1.5vw] flex-row-reverse justify-end">
              <span
                className="text-text"
                style={{ fontSize: "2.8vw" }}
              >
                Linked directly to each patient file
              </span>
              <div
                className="mt-[0.4vh] w-[1.2vw] h-[1.2vw] rounded-full shrink-0"
                style={{ background: "#E8A945" }}
              />
            </div>
            <div className="flex items-start gap-[1.5vw] flex-row-reverse justify-end">
              <span
                className="text-text"
                style={{ fontSize: "2.8vw" }}
              >
                Accessible from mobile and desktop
              </span>
              <div
                className="mt-[0.4vh] w-[1.2vw] h-[1.2vw] rounded-full shrink-0"
                style={{ background: "#E8A945" }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

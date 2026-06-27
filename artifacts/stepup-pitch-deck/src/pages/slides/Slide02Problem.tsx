export default function Slide02Problem() {
  return (
    <div dir="rtl" className="relative w-screen h-screen overflow-hidden bg-bg font-display">
      <div
        className="absolute inset-0"
        style={{
          background:
            "linear-gradient(160deg, #0F1B35 55%, #1a1530 100%)",
        }}
      />
      <div
        className="absolute top-0 left-0 right-0 h-[2px]"
        style={{ background: "linear-gradient(270deg, #E8A945, transparent)" }}
      />
      <div className="absolute inset-0 flex flex-col px-[8vw] pt-[8vh] pb-[6vh]">
        <div className="flex items-center gap-[1.5vw] mb-[3vh]">
          <span
            className="font-bold tracking-widest uppercase"
            style={{ color: "#E8A945", fontSize: "2vw" }}
          >
            Problem
          </span>
          <div
            className="h-[0.5vh] w-[4vw] rounded-full"
            style={{ background: "#E8A945" }}
          />
        </div>
        <h2
          className="font-black text-text tracking-tight leading-tight mb-[5vh] text-right"
          style={{ fontSize: "5.5vw", textWrap: "balance" }}
        >
          הצוות הפארה-רפואי
          <br />
          <span style={{ color: "#E8A945" }}>טובע בניירת</span>
        </h2>
        <div className="flex gap-[3vw] flex-1">
          <div className="flex-1 flex flex-col gap-[2vh]">
            <div
              className="rounded-[1.5vw] p-[2.5vh_2.5vw] text-right"
              style={{ background: "#162240" }}
            >
              <div
                className="font-bold text-text mb-[0.8vh]"
                style={{ fontSize: "3vw" }}
              >
                ניירת ידנית
              </div>
              <div
                className="text-muted"
                style={{ fontSize: "2.5vw" }}
              >
                Session notes written by hand, filed in folders, lost in stacks
              </div>
            </div>
            <div
              className="rounded-[1.5vw] p-[2.5vh_2.5vw] text-right"
              style={{ background: "#162240" }}
            >
              <div
                className="font-bold text-text mb-[0.8vh]"
                style={{ fontSize: "3vw" }}
              >
                דוחות שנכתבים בידיים
              </div>
              <div
                className="text-muted"
                style={{ fontSize: "2.5vw" }}
              >
                Progress reports take hours to compose and format manually
              </div>
            </div>
            <div
              className="rounded-[1.5vw] p-[2.5vh_2.5vw] text-right"
              style={{ background: "#162240" }}
            >
              <div
                className="font-bold text-text mb-[0.8vh]"
                style={{ fontSize: "3vw" }}
              >
                אין מעקב ריכוזי
              </div>
              <div
                className="text-muted"
                style={{ fontSize: "2.5vw" }}
              >
                Patient progress scattered across notebooks, no single source of truth
              </div>
            </div>
          </div>
          <div
            className="flex-1 rounded-[1.5vw] p-[3vh_2.5vw] flex flex-col gap-[1.5vh] text-right"
            style={{ background: "#162240" }}
          >
            <div
              className="font-black"
              style={{ color: "#E8A945", fontSize: "9vw", lineHeight: 1 }}
            >
              3+
            </div>
            <div
              className="font-bold text-text"
              style={{ fontSize: "3vw" }}
            >
              Hours per day
            </div>
            <div
              className="text-muted"
              style={{ fontSize: "2.5vw" }}
            >
              spent on administrative work per therapist
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

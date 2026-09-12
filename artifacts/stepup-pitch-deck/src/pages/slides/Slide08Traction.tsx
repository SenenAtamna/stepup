export default function Slide08Traction() {
  return (
    <div dir="rtl" className="relative w-screen h-screen overflow-hidden bg-bg font-display">
      <div
        className="absolute inset-0"
        style={{
          background:
            "linear-gradient(150deg, #0F1B35 50%, #101e3a 100%)",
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
            Where We Are Today
          </span>
          <div
            className="h-[0.5vh] w-[4vw] rounded-full"
            style={{ background: "#3ECFAA" }}
          />
        </div>
        <h2
          className="font-black text-text tracking-tight leading-tight mb-[5vh] text-right"
          style={{ fontSize: "5vw", textWrap: "balance" }}
        >
          בטא פעיל,
          <br />
          <span style={{ color: "#3ECFAA" }}>צומח</span>
        </h2>
        <div className="flex gap-[3vw] flex-1">
          <div className="flex-1 flex flex-col gap-[2.5vh]">
            <div
              className="rounded-[1.5vw] p-[2.5vh_2.5vw] flex-1 text-right"
              style={{ background: "#162240" }}
            >
              <div
                className="font-bold"
                style={{ color: "#3ECFAA", fontSize: "3vw", marginBottom: "1vh" }}
              >
                גישה מלאה לכולם
              </div>
              <div
                className="text-muted"
                style={{ fontSize: "2.5vw" }}
              >
                All features open during beta — session logging, smart reports, progress tracking, patient files, calendar
              </div>
            </div>
            <div
              className="rounded-[1.5vw] p-[2.5vh_2.5vw] flex-1 text-right"
              style={{ background: "#162240" }}
            >
              <div
                className="font-bold"
                style={{ color: "#3ECFAA", fontSize: "3vw", marginBottom: "1vh" }}
              >
                ללא כרטיס אשראי
              </div>
              <div
                className="text-muted"
                style={{ fontSize: "2.5vw" }}
              >
                No payment required to get started. No upgrade needed to use the system today.
              </div>
            </div>
          </div>
          <div
            className="flex-1 rounded-[1.5vw] p-[3vh_2.5vw] flex flex-col justify-between text-right"
            style={{ background: "#162240" }}
          >
            <div>
              <div
                className="font-black"
                style={{ color: "#E8A945", fontSize: "10vw", lineHeight: 1 }}
              >
                3
              </div>
              <div
                className="font-bold text-text mt-[1vh]"
                style={{ fontSize: "2.8vw" }}
              >
                Patients per therapist
              </div>
            </div>
            <div
              className="text-muted"
              style={{ fontSize: "2.4vw", lineHeight: 1.5 }}
            >
              Full access for every therapist — up to 3 active patients during the free trial period
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

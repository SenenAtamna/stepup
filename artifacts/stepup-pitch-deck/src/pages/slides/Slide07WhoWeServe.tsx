export default function Slide07WhoWeServe() {
  return (
    <div dir="rtl" className="relative w-screen h-screen overflow-hidden bg-bg font-display">
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 80% 60% at 50% 40%, #162240 0%, #0F1B35 70%)",
        }}
      />
      <div
        className="absolute top-0 left-0 right-0 h-[2px]"
        style={{ background: "linear-gradient(270deg, transparent, #E8A945, transparent)" }}
      />
      <div className="absolute inset-0 flex flex-col px-[8vw] pt-[8vh] pb-[6vh]">
        <div className="flex items-center gap-[1.5vw] mb-[3vh] flex-row-reverse justify-end">
          <span
            className="font-bold tracking-widest uppercase"
            style={{ color: "#E8A945", fontSize: "2vw" }}
          >
            Who We Serve
          </span>
          <div
            className="h-[0.5vh] w-[4vw] rounded-full"
            style={{ background: "#E8A945" }}
          />
        </div>
        <h2
          className="font-black text-text tracking-tight leading-tight mb-[5vh] text-right"
          style={{ fontSize: "5vw", textWrap: "balance" }}
        >
          בנויים לקליניקות
          <br />
          <span style={{ color: "#E8A945" }}>פארה-רפואיות</span>
        </h2>
        <div className="flex gap-[2.5vw] flex-1">
          <div
            className="flex-1 rounded-[1.5vw] p-[3vh_2.5vw] flex flex-col gap-[2vh] text-right"
            style={{ background: "#162240" }}
          >
            <div
              className="font-black text-text"
              style={{ fontSize: "5vw", lineHeight: 1 }}
            >
              &#9673;
            </div>
            <div
              className="font-bold text-text"
              style={{ fontSize: "3vw" }}
            >
              Speech Therapists
            </div>
            <div
              className="text-muted"
              style={{ fontSize: "2.5vw", lineHeight: 1.5 }}
            >
              מרפאים בדיבור — log articulation, language, and fluency goals per session
            </div>
          </div>
          <div
            className="flex-1 rounded-[1.5vw] p-[3vh_2.5vw] flex flex-col gap-[2vh] text-right"
            style={{ background: "#162240" }}
          >
            <div
              className="font-black"
              style={{ color: "#3ECFAA", fontSize: "5vw", lineHeight: 1 }}
            >
              &#9673;
            </div>
            <div
              className="font-bold text-text"
              style={{ fontSize: "3vw" }}
            >
              Occupational Therapists
            </div>
            <div
              className="text-muted"
              style={{ fontSize: "2.5vw", lineHeight: 1.5 }}
            >
              מרפאים בעיסוק — track fine motor, sensory processing, and daily living skills
            </div>
          </div>
          <div
            className="flex-1 rounded-[1.5vw] p-[3vh_2.5vw] flex flex-col gap-[2vh] text-right"
            style={{ background: "#162240" }}
          >
            <div
              className="font-black"
              style={{ color: "#5B8DEF", fontSize: "5vw", lineHeight: 1 }}
            >
              &#9673;
            </div>
            <div
              className="font-bold text-text"
              style={{ fontSize: "3vw" }}
            >
              Clinic Managers
            </div>
            <div
              className="text-muted"
              style={{ fontSize: "2.5vw", lineHeight: 1.5 }}
            >
              מנהלי קליניקות — oversee all therapists and patients from one dashboard
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

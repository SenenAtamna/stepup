export default function Slide09Pricing() {
  return (
    <div dir="rtl" className="relative w-screen h-screen overflow-hidden bg-bg font-display">
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 60% 50% at 50% 30%, #1a2c50 0%, #0F1B35 70%)",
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
            Plans & Pricing
          </span>
          <div
            className="h-[0.5vh] w-[4vw] rounded-full"
            style={{ background: "#E8A945" }}
          />
        </div>
        <h2
          className="font-black text-text tracking-tight leading-tight mb-[4vh] text-right"
          style={{ fontSize: "5vw", textWrap: "balance" }}
        >
          תוכניות לכל קליניקה
        </h2>
        <div className="flex gap-[2.5vw] flex-1">
          <div
            className="flex-1 rounded-[1.5vw] p-[3vh_2.5vw] flex flex-col gap-[2vh] border text-right"
            style={{ background: "#162240", borderColor: "#E8A945" }}
          >
            <div
              className="inline-block self-end px-[1.2vw] py-[0.5vh] rounded-full text-bg font-bold"
              style={{ background: "#E8A945", fontSize: "1.8vw" }}
            >
              Beta — Free
            </div>
            <div
              className="font-black text-text"
              style={{ fontSize: "6vw", lineHeight: 1 }}
            >
              &#x0024;0
            </div>
            <div
              className="text-muted"
              style={{ fontSize: "2.5vw" }}
            >
              Active today
            </div>
            <div
              className="h-[1px]"
              style={{ background: "#1e3060" }}
            />
            <div className="flex flex-col gap-[1.5vh]">
              <div className="flex items-center gap-[1.2vw] flex-row-reverse justify-end">
                <span className="text-text" style={{ fontSize: "2.5vw" }}>Up to 3 active patients</span>
                <div className="w-[1vw] h-[1vw] rounded-full shrink-0" style={{ background: "#E8A945" }} />
              </div>
              <div className="flex items-center gap-[1.2vw] flex-row-reverse justify-end">
                <span className="text-text" style={{ fontSize: "2.5vw" }}>All features included</span>
                <div className="w-[1vw] h-[1vw] rounded-full shrink-0" style={{ background: "#E8A945" }} />
              </div>
              <div className="flex items-center gap-[1.2vw] flex-row-reverse justify-end">
                <span className="text-text" style={{ fontSize: "2.5vw" }}>Smart reports, calendar, files</span>
                <div className="w-[1vw] h-[1vw] rounded-full shrink-0" style={{ background: "#E8A945" }} />
              </div>
            </div>
          </div>
          <div
            className="flex-1 rounded-[1.5vw] p-[3vh_2.5vw] flex flex-col gap-[2vh] text-right"
            style={{ background: "#162240" }}
          >
            <div
              className="inline-block self-end px-[1.2vw] py-[0.5vh] rounded-full font-bold"
              style={{ background: "#1d2f58", color: "#8BA0C8", fontSize: "1.8vw" }}
            >
              Clinic — Coming Soon
            </div>
            <div className="flex items-end gap-[1vw]">
              <div
                className="font-black"
                style={{ color: "#8BA0C8", fontSize: "6vw", lineHeight: 1 }}
              >
                TBD
              </div>
            </div>
            <div
              className="text-muted"
              style={{ fontSize: "2.5vw" }}
            >
              Per therapist / month
            </div>
            <div
              className="h-[1px]"
              style={{ background: "#1e3060" }}
            />
            <div className="flex flex-col gap-[1.5vh]">
              <div className="flex items-center gap-[1.2vw] flex-row-reverse justify-end">
                <span className="text-muted" style={{ fontSize: "2.5vw" }}>Unlimited patients</span>
                <div className="w-[1vw] h-[1vw] rounded-full shrink-0" style={{ background: "#8BA0C8" }} />
              </div>
              <div className="flex items-center gap-[1.2vw] flex-row-reverse justify-end">
                <span className="text-muted" style={{ fontSize: "2.5vw" }}>Multi-therapist dashboard</span>
                <div className="w-[1vw] h-[1vw] rounded-full shrink-0" style={{ background: "#8BA0C8" }} />
              </div>
              <div className="flex items-center gap-[1.2vw] flex-row-reverse justify-end">
                <span className="text-muted" style={{ fontSize: "2.5vw" }}>Priority support</span>
                <div className="w-[1vw] h-[1vw] rounded-full shrink-0" style={{ background: "#8BA0C8" }} />
              </div>
            </div>
          </div>
          <div
            className="flex-1 rounded-[1.5vw] p-[3vh_2.5vw] flex flex-col gap-[2vh] text-right"
            style={{ background: "#162240" }}
          >
            <div
              className="inline-block self-end px-[1.2vw] py-[0.5vh] rounded-full font-bold"
              style={{ background: "#1d2f58", color: "#8BA0C8", fontSize: "1.8vw" }}
            >
              Enterprise — Coming Soon
            </div>
            <div
              className="font-black"
              style={{ color: "#8BA0C8", fontSize: "6vw", lineHeight: 1 }}
            >
              Custom
            </div>
            <div
              className="text-muted"
              style={{ fontSize: "2.5vw" }}
            >
              For multi-location clinics
            </div>
            <div
              className="h-[1px]"
              style={{ background: "#1e3060" }}
            />
            <div className="flex flex-col gap-[1.5vh]">
              <div className="flex items-center gap-[1.2vw] flex-row-reverse justify-end">
                <span className="text-muted" style={{ fontSize: "2.5vw" }}>SSO integration</span>
                <div className="w-[1vw] h-[1vw] rounded-full shrink-0" style={{ background: "#8BA0C8" }} />
              </div>
              <div className="flex items-center gap-[1.2vw] flex-row-reverse justify-end">
                <span className="text-muted" style={{ fontSize: "2.5vw" }}>Custom reporting</span>
                <div className="w-[1vw] h-[1vw] rounded-full shrink-0" style={{ background: "#8BA0C8" }} />
              </div>
              <div className="flex items-center gap-[1.2vw] flex-row-reverse justify-end">
                <span className="text-muted" style={{ fontSize: "2.5vw" }}>Dedicated account team</span>
                <div className="w-[1vw] h-[1vw] rounded-full shrink-0" style={{ background: "#8BA0C8" }} />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

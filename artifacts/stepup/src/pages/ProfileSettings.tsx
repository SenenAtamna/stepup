import { useNavigate } from "react-router-dom";
import { useTherapist } from "@/hooks/use-therapist";
import { ProfileSettingsPage as ProfileSettingsContent } from "@/components/ProfileSettingsDialog";
import { Button } from "@/components/ui/button";
import { ContentLoader } from "@/components/PageLoader";

export default function ProfileSettings() {
  const navigate = useNavigate();
  const { therapist, loading, error, refetch } = useTherapist();

  if (loading) return <ContentLoader />;

  if (error || !therapist) {
    return (
      <section className="mx-auto max-w-xl space-y-4 rounded-2xl border bg-white p-6 text-center" dir="rtl">
        <h1 className="text-xl font-bold">לא ניתן לטעון את הגדרות הפרופיל</h1>
        <p className="text-sm text-slate-600">בדוק את החיבור ונסה שוב. פרטי החשבון שלך לא שונו.</p>
        <div className="flex justify-center gap-2">
          <Button type="button" variant="outline" onClick={() => void refetch()}>נסה שוב</Button>
          <Button type="button" onClick={() => navigate("/dashboard")}>חזרה ללוח הבקרה</Button>
        </div>
      </section>
    );
  }

  return (
    <ProfileSettingsContent
      therapist={therapist}
      onSuccess={async () => {
        await refetch();
      }}
    />
  );
}

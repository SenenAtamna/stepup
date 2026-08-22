import { Link, useLocation } from "react-router-dom";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { HeartPulse, ArrowRight } from "lucide-react";

const NotFound = () => {
  const location = useLocation();

  useEffect(() => {
    console.error(
      "404 Error: User attempted to access non-existent route:",
      location.pathname,
    );
  }, [location.pathname]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4" dir="rtl">
      <div className="text-center space-y-6 max-w-md">
        <div className="flex justify-center">
          <div className="bg-primary/10 p-4 rounded-3xl">
            <HeartPulse className="w-12 h-12 text-primary" />
          </div>
        </div>
        <div className="space-y-2">
          <h1 className="text-6xl font-black text-slate-900">404</h1>
          <p className="text-xl text-slate-600 font-bold">העמוד לא נמצא</p>
          <p className="text-sm text-slate-400">נראה שהגעת לכתובת שלא קיימת במערכת.</p>
        </div>
        <Button asChild className="rounded-xl h-12 px-8 text-base gap-2">
          <Link to="/dashboard">
            <ArrowRight className="w-4 h-4" />
            חזרה לדאשבורד
          </Link>
        </Button>
      </div>
    </div>
  );
};

export default NotFound;

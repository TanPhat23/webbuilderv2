
import { useState, useMemo } from "react";
import { useUser } from "@/features/auth/context/AuthContext";
import { Button } from "@/components/ui/button";
import { Link } from '@tanstack/react-router';
import {
  Download,
  FileText,
  Globe,
  TrendingUp,
  Loader2,
} from "lucide-react";
import ProfileHero from "./ProfileHero";
import PersonalInfoCard from "./PersonalInfoCard";
import RecentActivitiesCard from "./RecentActivitiesCard";
import { EditProfileDialog } from "./EditProfileDialog";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SubscriptionCard } from "./SubscriptionCard";
import { useUserProjects } from "@/features/projects/hooks/useProjects";
import { useTranslation } from "@/features/i18n";

export function ProfileContent() {
  const { user, isLoaded } = useUser();
  const { t, locale } = useTranslation();
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  
  const { data: projects = [], isLoading: projectsLoading } = useUserProjects();
  
  const profile = useMemo(() => {
    if (!user) return null;

    const createdAt = user.createdAt ? new Date(user.createdAt) : new Date();
    const joinDate = createdAt.toLocaleDateString(
      locale === "vi" ? "vi-VN" : "en-US",
      {
        month: "long",
        year: "numeric",
      },
    );

    const fullName = `${user.firstName} ${user.lastName}`.trim();

    return {
      name: fullName || user.username || t("dashboard.userMenu.defaultName"),
      email: user.email || t("profile.notProvided"),
      address: user.address || t("profile.notProvided"),
      bio: user.bio || t("profile.noBio"),
      joinDate,
      avatar: user.imageUrl || "",
      initials:
        `${user.firstName[0] || ""}${user.lastName[0] || ""}`.toUpperCase() ||
        "U",
      username: user.username,
    };
  }, [user, locale, t]);

  const stats = useMemo(
    () => [
      {
        label: t("profile.stats.projects"),
        value: projectsLoading ? "..." : projects.length.toString(),
        icon: FileText,
        color: "text-blue-500",
        bgColor: "bg-blue-500/10",
      },
      {
        label: t("profile.stats.published"),
        value: projectsLoading ? "..." : projects.filter((project) => project.published).length.toString(),
        icon: Globe,
        color: "text-pink-500",
        bgColor: "bg-pink-500/10",
      },
      {
        label: t("profile.stats.activity"),
        value: "100%",
        icon: TrendingUp,
        color: "text-green-500",
        bgColor: "bg-green-500/10",
      },
    ],
    [projects, projectsLoading, t]
  );

  const handleDownload = () => {
    if (!user) return;

    const data = {
      name: `${user.firstName} ${user.lastName}`.trim(),
      email: user.email,
      username: user.username,
      bio: user.bio,
      address: user.address,
      createdAt: user.createdAt,
    };

    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `profile-data-${new Date().toISOString().split("T")[0]}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  if (!isLoaded) {
    return (
      <div className="flex flex-1 items-center justify-center p-4">
        <div className="text-center space-y-4">
          <Loader2 className="h-8 w-8 animate-spin mx-auto text-primary" />
          <p className="text-muted-foreground">{t("profile.loading")}</p>
        </div>
      </div>
    );
  }

  if (!user || !profile) {
    return (
      <div className="flex flex-1 items-center justify-center p-4">
        <div className="text-center space-y-4">
          <p className="text-lg font-semibold">{t("profile.loadError")}</p>
          <Link to="/dashboard">
            <Button variant="outline">{t("profile.backToDashboard")}</Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="flex flex-1 flex-col gap-4 p-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold mb-2">{t("profile.title")}</h1>
            <p className="text-sm sm:text-base text-muted-foreground mt-1">
              {t("profile.subtitle")}
            </p>
          </div>
          <Button onClick={handleDownload} className="gap-2 w-full sm:w-auto">
            <Download className="h-4 w-4" />
            {t("profile.exportData")}
          </Button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {stats.map((stat) => (
            <Card
              key={stat.label}
              className="hover:shadow-lg transition-shadow duration-300"
            >
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">
                  {stat.label}
                </CardTitle>
                <stat.icon className={`h-4 w-4 ${stat.color}`} />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{stat.value}</div>
                <p className="text-xs text-muted-foreground font-medium">
                  {t("profile.stats.countHint", {
                    label: stat.label.toLowerCase(),
                  })}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>

        <div className="w-full">
          <ProfileHero
            profile={profile}
            stats={stats}
            onEditClick={() => setIsEditDialogOpen(true)}
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <PersonalInfoCard profile={profile} />
          <SubscriptionCard />
          <RecentActivitiesCard projects={projects} />
        </div>

        <div className="flex justify-end pt-4">
          <Link to="/dashboard">
            <Button variant="outline" className="gap-2">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                className="h-4 w-4"
              >
                <path d="m12 19-7-7 7-7" />
                <path d="M19 12H5" />
              </svg>
              {t("profile.backToDashboard")}
            </Button>
          </Link>
        </div>
      </div>

      <EditProfileDialog
        open={isEditDialogOpen}
        onOpenChange={setIsEditDialogOpen}
      />
    </>
  );
}

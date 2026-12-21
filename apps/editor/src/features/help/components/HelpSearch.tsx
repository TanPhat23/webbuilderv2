import { Search } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useTranslation } from "@/features/i18n";

interface HelpSearchProps {
    searchQuery: string;
    setSearchQuery: (query: string) => void;
}

export default function HelpSearch({ searchQuery, setSearchQuery }: HelpSearchProps) {
    const { t } = useTranslation();
    return (
        <Card className="bg-secondary/20 shadow-md">
            <CardContent className="pt-6">
                <div className="relative">
                    <Search className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
                    <Input
                        type="text"
                        placeholder={t("help.search.placeholder")}
                        className="h-12 bg-background pl-10 pr-4 text-base"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                    />
                </div>
            </CardContent>
        </Card>
    );
}
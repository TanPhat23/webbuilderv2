import React from "react";
import { motion } from "framer-motion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Check, Sparkles, ArrowRight } from "lucide-react";
import NumberFlow from "@number-flow/react";
import { cn } from "@webbuilder/site-runtime/lib/utils";
import { useNavigate } from "@tanstack/react-router";
import { useTranslation } from "@/features/i18n";
import { pricingPlans } from "@/features/subscription/constants/pricing";

// Plans come from the same constants the checkout uses, so the page cannot drift from the product.
const pro = pricingPlans.find((plan) => plan.id === "pro");
const yearlySaving =
  pro && typeof pro.price.monthly === "number" && typeof pro.price.yearly === "number"
    ? Math.round((1 - pro.price.yearly / pro.price.monthly) * 100)
    : 0;

export default function LandingPagePricing() {
  const { t } = useTranslation();
  const [frequency, setFrequency] = React.useState<"monthly" | "yearly">(
    "monthly",
  );
  const navigate = useNavigate();

  const handlePlanSelect = (planId: string) => {
    // Enterprise is priced by conversation, so it goes to the contact tab.
    navigate({ to: planId === "enterprise" ? "/helppage" : "/sign-up" });
  };

  return (
    <section className="relative w-full overflow-hidden px-4 py-24 text-center sm:px-8">
      <div className="flex flex-col items-center justify-center gap-8">
        <div className="flex flex-col items-center space-y-2">
          <motion.h2
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            className="font-display text-4xl leading-[1.05] sm:text-6xl"
          >
            {t("landing.pricing.headingPrefix")}{" "}
            <em className="text-[var(--landing-signal)]">{t("landing.pricing.headingAccent")}</em>
          </motion.h2>
        </div>

        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.4, delay: 0.2 }}
        >
          <Tabs
            defaultValue={frequency}
            onValueChange={(val) => setFrequency(val as "monthly" | "yearly")}
            className="bg-muted/30 inline-block rounded-full p-1 shadow-sm"
          >
            <TabsList className="bg-transparent">
              <TabsTrigger
                value="monthly"
                className="data-[state=active]:bg-background rounded-full transition-all duration-300 data-[state=active]:shadow-sm"
              >
                {t("landing.pricing.monthly")}
              </TabsTrigger>
              <TabsTrigger
                value="yearly"
                className="data-[state=active]:bg-background rounded-full transition-all duration-300 data-[state=active]:shadow-sm"
              >
                {t("landing.pricing.yearly")}
                <Badge
                  variant="secondary"
                  className="bg-primary/10 text-primary hover:bg-primary/15 ml-2"
                >
                  {t("landing.pricing.save", { percent: yearlySaving })}
                </Badge>
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </motion.div>

        <div className="mt-8 grid w-full max-w-6xl grid-cols-1 gap-6 md:grid-cols-3">
          {pricingPlans.map((plan, index) => (
            <motion.div
              key={plan.id}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.1 + index * 0.1 }}
              whileHover={{ y: -5 }}
              className="flex"
            >
              <Card
                className={cn(
                  "bg-secondary/20 relative h-full w-full text-left transition-all duration-300 hover:shadow-lg",
                  plan.popular
                    ? "ring-primary/50 dark:shadow-primary/10 shadow-md ring-2"
                    : "hover:border-primary/30",
                  plan.popular &&
                    "from-primary/[0.03] bg-gradient-to-b to-transparent",
                )}
              >
                {plan.popular && (
                  <div className="absolute -top-3 right-0 left-0 mx-auto w-fit">
                    <Badge className="bg-primary text-primary-foreground rounded-full px-4 py-1 shadow-sm">
                      <Sparkles className="mr-1 h-3.5 w-3.5" />
                      {t("landing.pricing.popular")}
                    </Badge>
                  </div>
                )}
                <CardHeader className={cn("pb-4", plan.popular && "pt-8")}>
                  <div className="flex items-center gap-2">
                    <div
                      className={cn(
                        "flex h-8 w-8 items-center justify-center rounded-full",
                        plan.popular
                          ? "bg-primary/10 text-primary"
                          : "bg-secondary text-foreground",
                      )}
                    >
                      <plan.icon className="h-4 w-4" />
                    </div>
                    <CardTitle
                      className={cn(
                        "text-xl font-bold",
                        plan.popular && "text-primary",
                      )}
                    >
                      {plan.name}
                    </CardTitle>
                  </div>
                  <CardDescription className="mt-3 space-y-2">
                    <p className="text-sm">{plan.description}</p>
                    <div className="pt-2">
                      {typeof plan.price[
                        frequency as keyof typeof plan.price
                      ] === "number" ? (
                        <div className="flex items-baseline">
                          <NumberFlow
                            className={cn(
                              "text-3xl font-bold",
                              plan.popular ? "text-primary" : "text-foreground",
                            )}
                            format={{
                              style: "currency",
                              currency: "USD",
                              maximumFractionDigits: 0,
                            }}
                            value={
                              plan.price[
                                frequency as keyof typeof plan.price
                              ] as number
                            }
                          />
                          <span className="text-muted-foreground ml-1 text-sm">
                            {frequency === "monthly"
                              ? t("landing.pricing.perMonthMonthly")
                              : t("landing.pricing.perMonthYearly")}
                          </span>
                        </div>
                      ) : (
                        <span
                          className={cn(
                            "text-2xl font-bold",
                            plan.popular ? "text-primary" : "text-foreground",
                          )}
                        >
                          {plan.price[frequency as keyof typeof plan.price]}
                        </span>
                      )}
                    </div>
                  </CardDescription>
                </CardHeader>
                <CardContent className="grid gap-3 pb-6">
                  {plan.features.map((feature, idx) => (
                    <motion.div
                      key={idx}
                      initial={{ opacity: 0, x: -5 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ duration: 0.3, delay: 0.5 + idx * 0.05 }}
                      className="flex items-center gap-2 text-sm"
                    >
                      <div
                        className={cn(
                          "flex h-5 w-5 items-center justify-center rounded-full",
                          plan.popular
                            ? "bg-primary/10 text-primary"
                            : "bg-secondary text-secondary-foreground",
                        )}
                      >
                        <Check className="h-3.5 w-3.5" />
                      </div>
                      <span
                        className={
                          plan.popular
                            ? "text-foreground"
                            : "text-muted-foreground"
                        }
                      >
                        {feature}
                      </span>
                    </motion.div>
                  ))}
                </CardContent>
                <CardFooter>
                  <Button
                    variant={plan.popular ? "default" : "outline"}
                    className={cn(
                      "w-full font-medium transition-all duration-300 group",
                      plan.popular
                        ? "bg-primary hover:bg-primary/90 hover:shadow-primary/20 hover:shadow-md"
                        : "hover:border-primary/30 hover:bg-primary/5 hover:text-primary",
                    )}
                    onClick={() => handlePlanSelect(plan.id)}
                  >
                    {plan.cta}
                    <ArrowRight className="ml-2 h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />
                  </Button>
                </CardFooter>
                {/* Subtle gradient effects */}
                {plan.popular ? (
                  <>
                    <div className="from-primary/[0.05] pointer-events-none absolute right-0 bottom-0 left-0 h-1/2 rounded-b-lg bg-gradient-to-t to-transparent" />
                    <div className="border-primary/20 pointer-events-none absolute inset-0 rounded-lg border" />
                  </>
                ) : (
                  <div className="hover:border-primary/10 pointer-events-none absolute inset-0 rounded-lg border border-transparent opacity-0 transition-opacity duration-300 hover:opacity-100" />
                )}
              </Card>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}

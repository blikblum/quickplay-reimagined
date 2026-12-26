import { zodResolver } from "@hookform/resolvers/zod";
import { useNavigate } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useStore } from "@/helpers/reatom";
import { profile } from "@/stores/profile";
import { profileSchema, type Profile } from "./schema";

export function HomePage() {
  const saved = useStore(profile);
  const navigate = useNavigate();
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Profile>({
    resolver: zodResolver(profileSchema),
    defaultValues: saved ?? { name: "", email: "" },
  });

  function submit(values: Profile) {
    profile.set(values);
    return navigate({ to: "/summary" });
  }

  return (
    <>
      <CardHeader>
        <h1 className="text-2xl font-semibold tracking-tight">
          {saved ? "Edit your profile" : "Create your profile"}
        </h1>
        <CardDescription>Enter your player details for this session.</CardDescription>
      </CardHeader>
      <CardContent>
        <form noValidate onSubmit={handleSubmit(submit)} className="space-y-5">
          <Field data-invalid={!!errors.name}>
            <FieldLabel htmlFor="name">Name</FieldLabel>
            <Input
              id="name"
              autoComplete="name"
              placeholder="Alex Morgan"
              {...register("name")}
              aria-invalid={!!errors.name}
              aria-describedby={errors.name && "name-error"}
            />
            <FieldError id="name-error">{errors.name?.message}</FieldError>
          </Field>
          <Field data-invalid={!!errors.email}>
            <FieldLabel htmlFor="email">Email address</FieldLabel>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              placeholder="alex@example.com"
              {...register("email")}
              aria-invalid={!!errors.email}
              aria-describedby={errors.email && "email-error"}
            />
            <FieldError id="email-error">{errors.email?.message}</FieldError>
          </Field>
          <Button className="w-full" size="lg" type="submit" disabled={isSubmitting}>
            {saved ? "Save changes" : "Continue"} <ArrowRight aria-hidden="true" />
          </Button>
        </form>
      </CardContent>
    </>
  );
}

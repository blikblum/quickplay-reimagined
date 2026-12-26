import { Link } from "@tanstack/react-router";
import { Pencil } from "lucide-react";
import { buttonVariants } from "@/components/ui/button-variants";
import { CardContent, CardHeader, CardFooter } from "@/components/ui/card";
import { useStore } from "@/helpers/reatom";
import { profile } from "@/stores/profile";

export function SummaryPage() {
  const saved = useStore(profile);
  return (
    <>
      <CardHeader>
        <h1 className="text-2xl font-semibold tracking-tight">Your profile</h1>
      </CardHeader>
      <CardContent>
        {saved ? (
          <dl className="space-y-4 wrap-anywhere">
            <div>
              <dt className="text-muted-foreground">Name</dt>
              <dd>{saved.name}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Email address</dt>
              <dd>{saved.email}</dd>
            </div>
          </dl>
        ) : (
          <p>You haven’t created a profile this session.</p>
        )}
      </CardContent>
      <CardFooter>
        <Link to="/" className={buttonVariants({ size: "lg", className: "w-full" })}>
          <Pencil aria-hidden="true" /> {saved ? "Edit profile" : "Create profile"}
        </Link>
      </CardFooter>
    </>
  );
}

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { Field, FormError } from "../components/Field";
import { LanguagePicker } from "../components/LanguagePicker";
import { Logo } from "../components/Layout";
import { signIn, type SignInResult } from "../lib/auth";

type Details = { email: string; password: string };

const PROBLEMS: Record<Exclude<SignInResult, "ok">, string> = {
  wrongDetails: "signIn.wrongDetails",
  unreachable: "signIn.unreachable",
  failed: "errors.genericRetry",
};

export function SignIn({ wasSignedOut = false }: { wasSignedOut?: boolean }) {
  return (
    <div className="flex min-h-screen flex-col">
      <div className="flex justify-end p-4">
        <LanguagePicker />
      </div>
      <main className="grid flex-1 place-items-center px-4 pb-16">
        <SignInPanel wasSignedOut={wasSignedOut} />
      </main>
    </div>
  );
}

function SignInPanel({ wasSignedOut }: { wasSignedOut: boolean }) {
  const { t } = useTranslation();
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <div className="panel flex w-full max-w-sm flex-col gap-6">
      <h1>
        <Logo className="text-strong" />
      </h1>
      {wasSignedOut && !problem && <p role="status">{t("signIn.signedOut")}</p>}
      <SignInForm problem={problem} onProblem={setProblem} />
      <p className="text-muted">{t("signIn.noAccount")}</p>
    </div>
  );
}

function SignInForm({
  problem,
  onProblem,
}: {
  problem: string | null;
  onProblem: (problem: string | null) => void;
}) {
  const { t } = useTranslation();
  const { register, handleSubmit, setFocus, formState } = useForm<Details>({
    defaultValues: { email: "", password: "" },
  });
  const { errors, isSubmitting } = formState;
  useEffect(() => setFocus("email"), [setFocus]);
  const submit = async ({ email, password }: Details) => {
    onProblem(null);
    const result = await signIn(email.trim(), password);
    if (result !== "ok") onProblem(PROBLEMS[result]);
  };
  return (
    <form onSubmit={handleSubmit(submit)} className="flex flex-col gap-4" noValidate>
      <Field label={t("signIn.email")} error={errors.email?.message}>
        {(id, invalid) => (
          <input
            id={id}
            type="email"
            className="input"
            autoComplete="username"
            aria-invalid={invalid}
            {...register("email", {
              validate: (email) => email.trim() !== "" || "signIn.enterEmail",
            })}
          />
        )}
      </Field>
      <Field label={t("signIn.password")} error={errors.password?.message}>
        {(id, invalid) => (
          <input
            id={id}
            type="password"
            className="input"
            autoComplete="current-password"
            aria-invalid={invalid}
            {...register("password", { required: "signIn.enterPassword" })}
          />
        )}
      </Field>
      <FormError message={problem} />
      <button type="submit" className="btn primary" disabled={isSubmitting}>
        {t("signIn.title")}
      </button>
    </form>
  );
}

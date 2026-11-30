import Link from "next/link";

type Props = {
  href: string;
  testId?: string;
};

export default function ResultateReturnLink({ href, testId = "resultate-return-link" }: Props) {
  return (
    <Link
      href={href}
      className="text-sm font-medium text-[var(--sce-primary)] underline-offset-2 hover:underline"
      data-testid={testId}
    >
      Zurück zu Resultate
    </Link>
  );
}
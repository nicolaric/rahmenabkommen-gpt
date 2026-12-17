type ErrorPageProps = {
  status: number;
  message: string;
  homeHref?: string;
  homeLabel?: string;
};

export function ErrorPage({
  status,
  message,
  homeHref,
  homeLabel,
}: ErrorPageProps) {
  return (
    <main className="flex min-h-screen flex-1 flex-col items-center justify-center bg-background px-4 text-center text-foreground">
      <div>
        <div className="flex items-center justify-center">
          <h1 className="mr-5 border-r border-border pr-6 text-2xl font-medium leading-[49px]">
            {status}
          </h1>
          <h2 className="m-0 text-sm font-normal leading-[49px]">{message}</h2>
        </div>
        {homeHref && homeLabel ? (
          <a
            href={homeHref}
            className="mt-5 inline-block text-sm text-foreground underline underline-offset-4"
          >
            {homeLabel}
          </a>
        ) : null}
      </div>
    </main>
  );
}

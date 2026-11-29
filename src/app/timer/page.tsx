import PageContainer from "@/components/PageContainer";
import PageHeader from "@/components/PageHeader";
import TimerWithConfig from "@/components/TimerWithConfig";

export default function TimerPage() {
  return (
    <PageContainer className="flex flex-col gap-3" width="reading">
      <PageHeader
        title={
          <>
            <span className="italic">Té</span>mporizador
          </>
        }
      />
      <TimerWithConfig />
    </PageContainer>
  );
}

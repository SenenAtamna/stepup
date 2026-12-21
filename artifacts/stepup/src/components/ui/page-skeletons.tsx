import React from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { TableCell, TableRow } from "@/components/ui/table";

type PageContentSkeletonProps = {
  showHeading?: boolean;
};

export function PageContentSkeleton({
  showHeading = true,
}: PageContentSkeletonProps) {
  return (
    <div
      dir="rtl"
      role="status"
      aria-label="טוען תוכן"
      aria-busy="true"
      className="mx-auto w-full max-w-6xl space-y-5 py-4"
      data-testid="page-content-skeleton"
    >
      {showHeading ? (
        <div className="flex items-center justify-between gap-4">
          <Skeleton className="h-8 w-40 rounded-lg" />
          <Skeleton className="h-10 w-28 rounded-lg" />
        </div>
      ) : null}
      <Skeleton className="h-24 w-full rounded-2xl" />
      <div className="grid gap-4 sm:grid-cols-2">
        <Skeleton className="h-36 w-full rounded-2xl" />
        <Skeleton className="h-36 w-full rounded-2xl" />
      </div>
      <Skeleton className="h-48 w-full rounded-2xl" />
    </div>
  );
}

type TableRowsSkeletonProps = {
  columns: number;
  rows?: number;
};

const CELL_WIDTHS = ["w-3/4", "w-1/2", "w-2/3", "w-5/6"];

export function TableRowsSkeleton({ columns, rows = 4 }: TableRowsSkeletonProps) {
  const safeColumns = Math.max(1, Math.floor(columns));
  const safeRows = Math.max(1, Math.floor(rows));

  return (
    <>
      {Array.from({ length: safeRows }, (_, rowIndex) => (
        <TableRow key={rowIndex} aria-hidden="true">
          {Array.from({ length: safeColumns }, (_, columnIndex) => (
            <TableCell key={columnIndex} className="py-4">
              <Skeleton
                className={`h-4 ${CELL_WIDTHS[(rowIndex + columnIndex) % CELL_WIDTHS.length]}`}
              />
            </TableCell>
          ))}
        </TableRow>
      ))}
    </>
  );
}

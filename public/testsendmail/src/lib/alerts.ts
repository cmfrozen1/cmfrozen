import Swal, { SweetAlertResult } from "sweetalert2";

const basePopupClass = {
  popup: "pg-swal-popup",
  title: "pg-swal-title",
  htmlContainer: "pg-swal-html",
  icon: "pg-swal-icon",
};

export function showSuccessAlert(
  title: string,
  text: string,
  confirmButtonText = "ตกลง"
): Promise<SweetAlertResult> {
  return Swal.fire({
    title,
    html: `<p class="text-slate-600">${text}</p>`,
    iconHtml:
      '<span class="inline-flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 text-2xl"><i class="fa-solid fa-circle-check"></i></span>',
    confirmButtonText,
    confirmButtonColor: "#059669",
    customClass: basePopupClass,
  });
}

export function showWarningAlert(
  title: string,
  text: string,
  confirmButtonText = "รับทราบ"
): Promise<SweetAlertResult> {
  return Swal.fire({
    title,
    html: `<p class="text-slate-600">${text}</p>`,
    iconHtml:
      '<span class="inline-flex h-16 w-16 items-center justify-center rounded-full bg-amber-100 text-amber-600 text-2xl"><i class="fa-solid fa-triangle-exclamation"></i></span>',
    confirmButtonText,
    confirmButtonColor: "#d97706",
    customClass: basePopupClass,
  });
}

export function showInfoAlert(
  title: string,
  htmlContent: string,
  confirmButtonText = "ปิดหน้าต่าง"
): Promise<SweetAlertResult> {
  return Swal.fire({
    title,
    html: htmlContent,
    iconHtml:
      '<span class="inline-flex h-16 w-16 items-center justify-center rounded-full bg-sky-100 text-sky-600 text-2xl"><i class="fa-solid fa-shield-halved"></i></span>',
    confirmButtonText,
    confirmButtonColor: "#0284c7",
    customClass: basePopupClass,
  });
}

export function showConfirmAlert(
  title: string,
  text: string,
  confirmButtonText = "ยืนยันดำเนินการ",
  cancelButtonText = "ยกเลิก"
): Promise<SweetAlertResult> {
  return Swal.fire({
    title,
    html: `<p class="text-slate-600">${text}</p>`,
    iconHtml:
      '<span class="inline-flex h-16 w-16 items-center justify-center rounded-full bg-indigo-100 text-indigo-600 text-2xl"><i class="fa-solid fa-circle-question"></i></span>',
    showCancelButton: true,
    confirmButtonText,
    cancelButtonText,
    confirmButtonColor: "#4f46e5",
    cancelButtonColor: "#64748b",
    reverseButtons: true,
    customClass: basePopupClass,
  });
}

export function showTeachableMomentAlert(
  templateTitle: string,
  redFlagSummaries: string[]
): Promise<SweetAlertResult> {
  const listHtml = redFlagSummaries
    .map(
      (item) =>
        `<li class="flex items-start gap-2 text-left text-sm text-slate-700"><i class="fa-solid fa-flag text-rose-500 mt-1 shrink-0"></i><span>${item}</span></li>`
    )
    .join("");

  return Swal.fire({
    title: "นี่คือการทดสอบ Phishing Simulation",
    html: `
      <div class="space-y-3 text-left">
        <div class="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <i class="fa-solid fa-circle-info mr-1.5 text-amber-600"></i>
          คุณเพิ่งคลิกหรือโต้ตอบกับอีเมลทดสอบ: <strong>${templateTitle}</strong> ระบบไม่ได้บันทึกข้อมูลหรือรหัสผ่านใดๆ ของคุณ
        </div>
        <div>
          <p class="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">
            จุดสังเกตความผิดปกติในอีเมลฉบับนี้
          </p>
          <ul class="space-y-1.5">${listHtml}</ul>
        </div>
        <p class="text-xs text-slate-500 pt-1">
          กรุณาทำบทเรียนสั้น Security Awareness ด้านล่างเพื่อเพิ่มทักษะการป้องกันภัยไซเบอร์ขององค์กร
        </p>
      </div>
    `,
    iconHtml:
      '<span class="inline-flex h-16 w-16 items-center justify-center rounded-full bg-rose-100 text-rose-600 text-2xl"><i class="fa-solid fa-user-shield"></i></span>',
    confirmButtonText: "เริ่มบทเรียนสั้น 3 นาที",
    confirmButtonColor: "#0f172a",
    width: "34rem",
    customClass: basePopupClass,
  });
}

export function showToast(
  message: string,
  variant: "success" | "info" | "warning" = "success"
): void {
  const iconMap = {
    success: '<i class="fa-solid fa-check text-emerald-500"></i>',
    info: '<i class="fa-solid fa-circle-info text-sky-500"></i>',
    warning: '<i class="fa-solid fa-triangle-exclamation text-amber-500"></i>',
  };

  void Swal.fire({
    toast: true,
    position: "top-end",
    showConfirmButton: false,
    timer: 3200,
    timerProgressBar: true,
    html: `<div class="flex items-center gap-2.5 text-sm font-medium text-slate-800">${iconMap[variant]}<span>${message}</span></div>`,
    customClass: {
      popup: "pg-swal-popup !p-3 !rounded-xl",
    },
  });
}

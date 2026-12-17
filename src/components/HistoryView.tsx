import React from 'react';
import { Clock, EyeOff, Image as ImageIcon, Trash2, Volume2, VolumeX } from 'lucide-react';
import { BlackoutEvent } from '../types';

interface HistoryViewProps {
  history: BlackoutEvent[];
  onClearHistory: () => void;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  history,
  onClearHistory,
}) => {
  const totalSeconds = history.reduce((acc, item) => acc + item.durationSeconds, 0);

  return (
    <div className="space-y-6">
      <section className="bg-white dark:bg-[#0c0c0e] border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-neutral-200 dark:border-neutral-800">
          <div>
            <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
              سجل مرات الحجب
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5 tabular-nums">
              إجمالي مرات الاستخدام: {history.length} · المدة المحجوبة كلياً: {totalSeconds} ثانية
            </p>
          </div>

          {history.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-xl border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300 hover:text-red-500 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>مسح السجل</span>
            </button>
          )}
        </div>

        {history.length === 0 ? (
          <div className="py-12 text-center space-y-2">
            <EyeOff className="w-7 h-7 text-neutral-400 mx-auto" aria-hidden="true" />
            <p className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
              لم تسجّل أي عملية حجب بعد
            </p>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              عند استخدام زر الطوارئ أو المؤقت، ستظهر تفاصيل الجلسة ومدتها هنا.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto mt-2">
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-neutral-800 text-xs text-neutral-500 dark:text-neutral-400">
                  <th className="py-3 px-3 font-medium">الوقت</th>
                  <th className="py-3 px-3 font-medium">الشاشة</th>
                  <th className="py-3 px-3 font-medium">النوع</th>
                  <th className="py-3 px-3 font-medium">شكل الحجب</th>
                  <th className="py-3 px-3 font-medium">الصوت</th>
                  <th className="py-3 px-3 font-medium text-left">المدة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80 text-xs">
                {history.map((item) => (
                  <tr key={item.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-900/50">
                    <td className="py-3 px-3 font-mono tabular-nums text-neutral-700 dark:text-neutral-300">
                      {item.startedAt}
                    </td>
                    <td className="py-3 px-3 font-medium text-neutral-900 dark:text-neutral-100">
                      {item.tvName}
                    </td>
                    <td className="py-3 px-3 text-neutral-600 dark:text-neutral-300">
                      {item.triggerType === 'timed' ? (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 text-teal-500" aria-hidden="true" />
                          <span>مؤقت ({item.plannedSeconds} ث)</span>
                        </span>
                      ) : (
                        <span>يدوي فوري</span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-neutral-600 dark:text-neutral-300">
                      {item.coverMode === 'black' ? (
                        <span>سواد تام</span>
                      ) : (
                        <span className="inline-flex items-center gap-1">
                          <ImageIcon className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>صورة (16:9)</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-neutral-600 dark:text-neutral-300">
                      {item.wasMuted ? (
                        <span className="inline-flex items-center gap-1 text-amber-500">
                          <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>مكتوم / خافت</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-emerald-500">
                          <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>مستمر</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-left text-neutral-800 dark:text-neutral-200">
                      {item.durationSeconds} ث
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};

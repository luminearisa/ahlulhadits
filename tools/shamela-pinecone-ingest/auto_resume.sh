#!/bin/bash
# Lanjutkan ingest kitab 2186 (المجموع شرح المهذب) sampai TUNTAS secara otomatis.
# - Berhenti sendiri begitu semua halaman selesai.
# - Jika kuota Gemini habis, menunggu 30 menit lalu mencoba lagi.
# - Aman dihentikan kapan saja: kill <PID> dari file auto_resume.pid
cd /home/u900275524/syntaf-data/rag-ingest || exit 1

TOTAL=4868
LOG=auto_resume.log
echo $$ > auto_resume.pid
echo "[$(date '+%F %T')] auto-resume aktif (PID $$)" >> "$LOG"

while true; do
  DONE=$(sqlite3 progress_test_syafii.sqlite 'select count(*) from done;' 2>/dev/null)
  [ -z "$DONE" ] && DONE=0

  if [ "$DONE" -ge "$TOTAL" ]; then
    echo "[$(date '+%F %T')] SELESAI: $DONE/$TOTAL halaman" >> "$LOG"
    exit 0
  fi

  if ! pgrep -f 'ingest[.]py --books 2186' >/dev/null 2>&1; then
    echo "[$(date '+%F %T')] progres $DONE/$TOTAL — mencoba ingest" >> "$LOG"
    python3 -u ingest.py --books 2186 --namespace test_syafii --full-scan \
      --rpm 120 --concurrency 4 --expected-pages 4869 >> ingest_syafii.log 2>&1
    echo "[$(date '+%F %T')] ingest berhenti (lihat ingest_syafii.log)" >> "$LOG"
  fi

  sleep 1800
done

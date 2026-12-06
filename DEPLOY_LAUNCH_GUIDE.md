# ClickFrame AI Studio — 인터넷 배포 가이드 (Render / Cloud Run / Railway)

`http://127.0.0.1:4173`은 내 PC 전용 주소이므로, 다른 컴퓨터·휴대폰에서 접속하려면 아래 절차대로 클라우드에 배포하면 정식 `https://` 주소가 발급됩니다.

---

## 1. 배포 전 보안 체크리스트
- `.env`, `data/`, `rebiz-out/`는 `.gitignore` 및 `.dockerignore`로 제외되어 있어 GitHub·Docker에 절대 올라가지 않습니다.
- 실결제 키(`sk_live_`, `live_sk_` 등)가 들어가면 `guardTestMode`가 서버 시작을 차단합니다.
- 배포 환경(`RENDER=true`, `K_SERVICE`, `NODE_ENV=production`)에서는 `POST /api/save-key`가 자동 비활성화(`403`)되며, 모든 키는 호스팅 대시보드의 환경변수로만 관리됩니다.
- **권장**: 채팅이나 테스트 중 노출된 Kakao / Google Client Secret은 배포 전에 각 개발자 콘솔에서 재발급(회전)해 새 값으로 등록하세요.

---

## 2. 가장 쉬운 무료 HTTPS 배포: Render (`render.yaml` 포함)

### ① GitHub 저장소 생성 및 푸시
GitHub에서 **Private(또는 Public) 새 저장소**를 만든 뒤 PowerShell에서 실행:
```powershell
Set-Location "C:\Users\user\.gemini\antigravity\scratch\clickframe-studio"
git add .
git commit -m "Prepare ClickFrame AI Studio for cloud deployment"
git remote add origin https://github.com/<본인아이디>/clickframe-studio.git
git push -u origin main
```

### ② Render 연결 ([dashboard.render.com](https://dashboard.render.com))
1. **New + → Blueprint** 선택 → 방금 올린 `clickframe-studio` GitHub 저장소 연결 (`render.yaml` 자동 인식)
2. 환경변수 입력 화면에서 본인 키 입력:
   - `GEMINI_API_KEY`: Gemini API 키
   - `KAKAO_CLIENT_ID`, `KAKAO_CLIENT_SECRET`: 카카오 REST API 키 & 시크릿
   - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`: Google OAuth 클라이언트 ID & 시크릿
   - `ADMIN_EMAILS`: 관리자 환불 처리용 본인 이메일 (선택)
   - *(Render는 `RENDER_EXTERNAL_URL`을 자동 주입하므로 `PUBLIC_URL`을 따로 적지 않아도 OAuth Redirect URI가 자동 설정됩니다.)*
3. **Apply** 클릭 → 1~2분 뒤 `https://clickframe-studio-xxxx.onrender.com` 주소 발급 완료!

> **데이터 영속성 참고**: Render 무료(Free) 플랜은 컨테이너 재시작 시 로컬 파일(`data/db.sqlite`)이 초기화됩니다. 회원·주문 데이터를 영구 보관하려면 Render Persistent Disk(`DATA_DIR=/var/data`)를 붙이거나 `.env`의 `DB=supabase` / `DB=sql`로 외부 DB를 연결하세요.

---

## 3. 대안: Google Cloud Run / Railway / Fly.io (`Dockerfile` 포함)
포함된 `Dockerfile`은 Node 22(`node:sqlite` 내장), 비루트 실행(`USER node`), `/api/health` 헬스체크가 구성되어 있습니다.

예) Google Cloud Run 배포:
```bash
gcloud run deploy clickframe-studio \
  --source . \
  --region asia-northeast3 \
  --allow-unauthenticated \
  --set-env-vars "NODE_ENV=production,DB=sqlite,PAYMENTS=mock,CURRENCY=KRW"
```
배포 후 발급된 HTTPS 주소를 `PUBLIC_URL` 환경변수로 등록하세요.

---

## 4. 배포 직후 소셜 로그인 Redirect URI 추가 (필수!)
발급된 배포 주소가 예를 들어 `https://clickframe-studio.onrender.com`이라면:

1. **카카오디벨로퍼스** → `앱 → 플랫폼 키 → REST API 키` → **카카오 로그인 리다이렉트 URI**에 추가:
   ```text
   https://clickframe-studio.onrender.com/auth/kakao/callback
   ```
2. **Google Cloud 콘솔** → `클라이언트` → **승인된 리디렉션 URI**에 추가:
   ```text
   https://clickframe-studio.onrender.com/auth/google/callback
   ```

이제 다른 컴퓨터·휴대폰 어디서든 `https://clickframe-studio.onrender.com`에 접속해 카카오·Google 로그인, AI 썸네일 생성, 테스트 결제까지 바로 사용할 수 있습니다.

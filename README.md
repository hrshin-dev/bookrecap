# 2026 Reading Recap

2026년 한 해 동안 읽은 책을 검색해서 담고, **리캡 카드**와 **독서 영수증**을 이미지로 저장하는 페이지예요.
코드는 GitHub에 두고, 배포는 Vercel로 해요. 카카오 API 키는 Vercel에만 저장돼서 공개되지 않아요.

## 기능

- 카카오 책 검색으로 책 찾기 → 읽은 달을 골라 책장에 담기
- 책장에서 읽은 달 바꾸기, 빼기, ★ 올해의 책 고르기 (최대 3권)
- 리캡 카드: 총 권수, 월별 막대(책 표지), 올해의 책, 가장 많이 읽은 달·첫 책·마지막 책·자주 만난 작가
- 독서 패턴: 국내/해외 작가 비율, 많이 읽은 작가 TOP 5, 만난 작가 수, 국내·해외 작가 1위
  - 국내/해외는 자동으로 붙어요. 번역자가 있거나 저자 이름에 한글이 없으면 '해외'로 분류해요. 책장에서 태그를 눌러 바꿀 수 있어요.
- 영수증: 읽은 책 목록, 정가 합계, 국내/해외 권수, 작가 수, 올해의 책, 메모, 바코드
- 이미지 저장 (html2canvas)
- 담은 책은 브라우저(localStorage)에 저장돼요. 같은 기기·같은 브라우저에서만 남아 있어요.

## 파일 구조

| 파일 | 역할 |
|---|---|
| `index.html` | 화면 구조 |
| `style.css` | 디자인 |
| `app.js` | 검색, 책장, 리캡 카드, 영수증, 이미지 저장 |
| `api/search.js` | 서버 함수. 키를 붙여 카카오 책 검색을 대신 호출해요. |
| `api/cover.js` | 서버 함수. 카카오 표지 이미지를 내 사이트 주소로 대신 받아 와요. |
| `.env.example` | 로컬 실행용 환경 변수 예시 |

### 키는 어디에 있나요?

```
브라우저 → /api/search (키 없음) → Vercel 서버 함수가 키를 붙여서 → 카카오
```

- 키는 **Vercel 환경 변수 `KAKAO_REST_KEY`** 에만 있어요. 코드, GitHub, 방문자 브라우저에는 나오지 않아요.
- 내 컴퓨터에서 실행할 때 쓰는 `.env.local` 은 `.gitignore`에 있어서 GitHub에 올라가지 않아요.

## 1. GitHub에 올리기

1. GitHub에서 새 저장소를 만들어요. (예: `bookrecap`, Public이든 Private이든 괜찮아요)
2. 이 폴더의 파일을 올려요. **`.env.local`은 올리지 마세요.** (git을 쓰면 `.gitignore`가 알아서 빼 줘요)

## 2. Vercel로 배포하기

1. [vercel.com](https://vercel.com)에 GitHub 계정으로 로그인해요.
2. **Add New → Project** → 방금 만든 GitHub 저장소를 **Import** 해요.
3. **Environment Variables**에 아래 값을 넣어요.
   - Name: `KAKAO_REST_KEY`
   - Value: 카카오 REST API 키
4. **Deploy**를 누르면 1분 안에 `https://<프로젝트이름>.vercel.app` 주소가 생겨요.

이후로는 GitHub에 수정한 파일을 올릴 때마다 Vercel이 자동으로 다시 배포해요.
키를 나중에 넣거나 바꿨다면 Vercel 프로젝트의 **Settings → Environment Variables**에서 바꾸고 **Redeploy** 해 주세요.

## 3. 내 컴퓨터에서 실행해 보기 (선택)

서버 함수가 있어서 `index.html`을 더블클릭하거나 단순한 파일 서버로 열면 검색이 되지 않아요. Vercel CLI로 실행해요.

```bash
cp .env.example .env.local
```

`.env.local` 에 키를 넣은 다음:

```bash
npx vercel dev
```

## 참고

- `api/cover.js`는 카카오·다음 이미지 서버(`kakaocdn.net`, `daumcdn.net`) 주소만 중계해요. 다른 주소는 거절해요.
- 누군가 내 사이트의 `/api/search` 주소를 직접 불러서 하루 검색 한도를 쓰는 것까지는 막지 못해요. 그래도 키 자체는 새어 나가지 않아요.

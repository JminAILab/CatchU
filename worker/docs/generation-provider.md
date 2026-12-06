# 생성의 실제 제공자 — Anthropic Claude API (#120)와 판정 공급자 (CR3)

> [설명 초안·생각해볼 질문·Catch 제목 생성](generation.md)의 제공자 경계(`GenerationProvider`)에 붙이는 실제 제공자 어댑터다. CR3의 판정 공급자(OpenAI Decisions·Claude) 호출 설정은 아래 [「판정 공급자 (CR3)」](#판정-공급자-cr3)에 있다. 제공자·시작 모델·처리 위치는 [#119 결정](https://github.com/JminAILab/CatchU/issues/119#issuecomment-6159097353)(2026-10-14)을 따른다. 코드는 `app/generation/claude.py`다. 큐 소비자의 LIVE 처리가 후보가 있을 때 자식 프로세스 안에서 한 번 만든다([큐 소비자 「구조」](queue-consumer.md#구조)). 실제 Claude 호출은 로컬 시험대뿐 아니라 2026-11-18~19 EKS 실제 분석에서도 확인했다. 로컬 비교·실제 검수·EKS 수신과 화면 확인 범위는 [worker README](../README.md#mock-범위와-실제-연결-확인)에 구분했다.

## 요청 설정

| 항목 | 값 | 이유 |
|---|---|---|
| 접속 주소·자격정보 | `https://api.anthropic.com`을 코드에 고정하고 API 키와 함께 SDK 클라이언트에 직접 넘긴다. `ANTHROPIC_CUSTOM_HEADERS` 환경변수가 있으면 어댑터를 만들지 않는다 | `ANTHROPIC_BASE_URL`·`ANTHROPIC_API_KEY`·`ANTHROPIC_AUTH_TOKEN`이 주소·자격정보를 바꾸지 못하게 한다. SDK는 `ANTHROPIC_CUSTOM_HEADERS`를 머리글로 붙이고 그 머리글이 `x-api-key`·`Host`까지 덮어쓴다 |
| HTTP 전송 | 환경변수를 읽지 않는 전송을 직접 만들어 넘긴다(`HTTPS_PROXY` 같은 프록시 변수를 쓰지 않음). redirect를 따라가지 않는다(SDK 기본은 따라간다). 전송의 네트워크 백엔드를 감싸 호출 마감을 지킨다(아래 「시간 제한」) | [보안 점검](../../docs/CatchU_security_checks.md) 「외부 호출」. 인증서는 시스템 설정을 따르므로 Linux에서는 `SSL_CERT_FILE`도 따른다(GitHub 수집 전송과 같다) |
| 응답 크기 | 응답 본문을 256 KiB까지만 받고 넘으면 그 자리에서 끊는다(오류 응답도). 압축하지 않은 응답만 요청하고(`Accept-Encoding: identity`) 압축된 응답은 받지 않는다 | 「외부 호출」의 응답 크기 상한. SDK는 본문을 끝까지 읽은 뒤 해석하고, `max_tokens`는 HTTP 본문 크기를 막지 않는다. 압축된 응답은 풀린 크기를 미리 셀 수 없다 |
| SDK 재시도 | `max_retries=0`. SDK 기본은 2회이고 시간 초과·409·429·5xx·연결 오류를 다시 보낸다 | #120 「실제 제공자 SDK의 기본 재시도는 끈다」 |
| 시간 제한 | 요청의 시간 제한(생성 45초·고쳐 쓰기 20초)을 호출마다 넘기고, 같은 값을 호출 전체의 마감으로 쓴다. 연결·TLS·요청 쓰기·응답 읽기의 네트워크 대기마다 마감까지 남은 시간만 기다리고, 마감이 지났으면 바로 시간 초과로 끊는다. 머리글을 받은 직후·본문 조각마다·본문 끝에서도 지난 시간을 다시 본다 | 생성 흐름은 남은 시간이 그만큼 있을 때만 호출을 시작하므로 남은 시간 이하다. SDK에 넘긴 시간 제한은 네트워크 대기 한 번마다 새로 걸려, 서버가 머리글·청크 구분 정보·본문을 그보다 짧은 간격으로 조금씩 보내면 호출이 끝나지 않는다. HTTPX2 전송은 네트워크 백엔드를 받는 인자가 없어 만든 뒤 연결 풀의 백엔드를 감싼다(판본은 잠금 파일로 고정, 구조가 바뀌면 만들 때 멈추고 시험이 실패한다). 이름 조회(DNS)는 이 마감 밖이다. 시간 제한을 넘겨 끝난 호출은 거절·잘림·호출 오류로 끝났어도 생성 흐름이 시간 초과로 다룬다([생성 「응답과 판정」](generation.md#응답과-판정)) |
| 모델 | 생성 호출과 제목 고쳐 쓰기 호출을 각각 정한다(`ClaudeModels`). 기본은 생성 호출 `claude-sonnet-5-5`, 제목 고쳐 쓰기 `claude-haiku-5-5`다. 2026-10-19에 생성 호출도 Haiku 5.5로 두기로 했다가([#119 기록](https://github.com/JminAILab/CatchU/issues/119#issuecomment-6257238186)) 2026-12-06 팀장 결정으로 생성 호출을 Sonnet 5.5로 바꿨다([#706](https://github.com/JminAILab/CatchU/issues/706)). 비교와 이유는 [생성 호출 한도와 운영 로그 「모델」](generation-limits.md#모델)에 있다 | 실패한 호출을 다른 모델로 다시 보내지 않는다(#120 「모델 대체」를 추가하지 않음). 표에 있는 모델(Haiku 5.5·Sonnet 5.5)만 받아, 30일 보관이 필수인 모델이나 단가가 큰 모델을 설정 실수로 쓰지 않게 한다 |
| 생각(thinking) | 끈다. Haiku 5.5는 `disabled`, Sonnet 5.5는 `disabled`를 400으로 거절해 `between_tools` | 고르기 위주의 짧은 JSON 응답이고, 생각 토큰도 출력으로 과금된다 |
| 응답 모양 | 구조화된 출력(`output_config.format`, `json_schema`)으로 호출 종류마다 고정 스키마를 보낸다. 생성은 `fragments`·`title`·`questions`, 고쳐 쓰기는 `title`만이고, 항목은 정해 둔 키·종류 값만 받는다(`additionalProperties: false`). 배열 개수 제약은 넣지 않는다 | 2026-10-19 팀장 결정. 응답이 JSON이 아니어서 설명·질문을 모두 잃는 일을 API 쪽에서 막는다(아래 「구조화된 출력의 근거」). 구조화된 출력은 배열 개수 제약을 받지 않아 개수·지목·이름은 생성 흐름이 그대로 확인한다([생성 「응답과 판정」](generation.md#응답과-판정)). 스키마가 고정이라 처음 컴파일한 뒤에는 API 쪽 캐시(24시간)를 쓴다 |
| 최대 출력 | `max_tokens` = 최대 출력 바이트(6,000)와 4,000 가운데 큰 값 | 토큰 수와 응답 글 길이는 일대일이 아니어서(SDK 설명) 최대 출력 안의 응답이 잘리지 않는다고 보장하지는 못한다. 잘리면 `max_tokens` 멈춤으로 와 응답 전체를 쓰지 않는다 |
| 처리 위치 | 요청마다 `inference_geo="us"` | #119 결정(미국 처리). 작업 공간 쪽 미국 고정은 팀장의 Console 확인 몫이다 |
| 지시문·자료 | 지시문은 `system`, 자료는 `user` 칸 | 신뢰할 수 없는 자료를 지시문과 섞지 않는다 |

두 모델의 생각 끔 설정과 `inference_geo`, `Accept-Encoding: identity`는 2026-10-16~18 로컬 실제 호출에서 받아들여졌다(모두 `end_turn`, 추론 위치 `us`). 구조화된 출력은 2026-10-19 Haiku 5.5 로컬 실제 호출(생성·고쳐 쓰기)에서 확인했고, Sonnet 5.5 생성 호출과 함께 쓴 것은 2026-12-06 로컬 실제 호출 10번에서 확인했다(모두 `end_turn`, 읽지 못한 응답 0, 호출 평균 약 7초). Sonnet 5.5로 제목 고쳐 쓰기를 부른 적은 없다.

### 구조화된 출력의 근거

로컬 시험대의 실제 팀 프로젝트(설명·질문 92칸, Haiku 5.5 + 이름 목록) 두 번에서, 응답을 JSON으로 읽지 못한 생성 호출이 한 번씩 있어 그 후보의 설명·질문 4칸을 잃었다(2026-10-18). 구조화된 출력과 모양 검사 완화를 함께 넣은 두 번(2026-10-19)에서는 읽지 못한 응답이 0회였다. 대가로 입력 토큰이 약 16% 늘어 1건 비용이 약 $0.040에서 $0.046이 됐다(숫자는 [생성 호출 한도와 운영 로그 「모델」](generation-limits.md#모델)).

## 응답과 실패

| SDK 결과 | 어댑터가 내는 것 | 생성 흐름의 실패 코드 |
|---|---|---|
| 멈춘 이유 `end_turn` | 응답의 글(text 블록) | 응답 판정을 거친다 |
| `max_tokens`(최대 출력에서 잘림), 응답 본문이 받는 상한을 넘음 | `UnusableResponse("TOO_LARGE")` | `GENERATION_RESPONSE_TOO_LARGE` |
| `refusal`(정상 응답 안의 거절)과 그 밖의 멈춤 | `UnusableResponse("UNREADABLE")` | `GENERATION_RESPONSE_UNREADABLE` |
| SDK 시간 초과 | `TimeoutError` | `GENERATION_TIMEOUT` |
| 연결 실패, 오류 응답(400·401·402·403·404·409·413·429·500·504·529 등), 모양이 맞지 않는 응답(JSON이 아님·잘못된 UTF-8·자릿수 상한을 넘는 정수·너무 깊은 중첩·칸 누락·자료형이 다름), 압축된 응답 | `ProviderError` | `GENERATION_CALL_FAILED` |

- 어느 경우에도 다시 보내지 않는다. 504(Anthropic 쪽 처리 시간 초과)는 시간 초과가 아니라 호출 실패다.
- 시간 제한을 넘겨 끝난 호출은 거절·잘림·호출 오류로 끝났어도 `GENERATION_TIMEOUT`이다.
- SDK는 응답 모양을 엄격히 검사하지 않아 칸이 빠져도 응답 객체를 만들고, 본문 해석 오류(`ValueError`·`RecursionError`)는 감싸지 않고 그대로 낸다. 어댑터는 둘 다 받아 쓰는 칸(글·멈춘 이유·모델·사용량)의 모양을 확인하고, 맞지 않으면 다른 예외로 새지 않고 `ProviderError`로 끝낸다.
- 예외에는 원인 이름만 넣는다. SDK 예외에는 응답 원문·요청 본문·키 머리글이 들어 있어, 새 예외는 except 밖에서 내 원인(`__cause__`)으로도 문맥(`__context__`)으로도 잇지 않는다.
- `UnusableResponse`는 `ProviderError`의 하위라, 이를 모르는 쪽에서도 호출 실패로 처리된다.

## 운영 로그

`app.generation.claude`가 호출마다 한 줄 남긴다.

- 응답이 오면 「생성 제공자 응답」: 호출 종류, 응답의 모델 ID, 멈춘 이유, 거절 분류(거절일 때), 입력·출력 토큰 수, 추론 위치, 걸린 시간, Anthropic 요청 ID. 정상 끝은 INFO, 그 밖은 WARNING이다.
- 실패면 「생성 제공자 실패」(WARNING): 호출 종류, 요청한 모델, 원인 이름, 상태 코드, 오류 종류, 걸린 시간, Anthropic 요청 ID.
- 원인 이름은 `TIMEOUT`·`CONNECTION`·`INVALID_RESPONSE`·`RESPONSE_TOO_LARGE`와 상태 코드별 이름(`BAD_REQUEST`·`AUTHENTICATION`·`BILLING`·`PERMISSION`·`NOT_FOUND`·`CONFLICT`·`REQUEST_TOO_LARGE`·`RATE_LIMIT`·`SERVER_ERROR`·`SERVER_TIMEOUT`·`OVERLOADED`·`HTTP_ERROR`)이다. 모든 후보를 실패시키는 비용 원인 셋은 공식 문서(2026-10-14 확인)의 표시로 따로 가른다.
  - `CREDIT_EXHAUSTED`: 오류 메시지가 「Your credit balance is too low」로 시작한다. 월 크레딧 소진이며 상태 코드가 문서에 없어 어느 코드로 와도 이 이름이다.
  - `SPEND_CAP`: 429이고 `error.details.error_code`가 `enforced_spend_limit_reached`다. 등급의 월 지출 상한이며 다음 달 1일(UTC)까지 계속 실패한다.
  - `SPEND_LIMIT`: 400이고 메시지가 「You have reached your specified (workspace) API usage limits」로 시작한다. 직접 정한 지출 상한이다.
- 응답에서 온 멈춘 이유·거절 분류·오류 종류는 공식 값 목록에 있을 때만, 모델 ID·추론 위치·요청 ID는 영문·숫자·`._:-`로 된 128자 이하일 때만 그대로 적고, 아니면 `OTHER`·`INVALID`로 적는다. 원문이나 줄바꿈이 로그에 들어가지 않게 하기 위해서다.
- 지시문·자료·응답 글·오류 메시지 원문·거절 설명·API 키는 남기지 않는다. SDK는 DEBUG 수준에서 요청 본문 전체를 로그에 남긴다. 상위 로거 수준으로는 하위 로거가 만든 기록을 막지 못하므로, 어댑터를 만들 때 SDK 로거(`anthropic`과 그 하위) 모두에 INFO 아래 기록을 버리는 필터를 단다. 하위 로거에 DEBUG 수준·핸들러를 직접 달거나 `ANTHROPIC_LOG=debug`를 켜도 남지 않는다. HTTP 라이브러리도 HTTPX2는 INFO에 서버가 보낸 상태 설명을, HTTPCore2는 DEBUG에 응답 머리글과 프로토콜 오류의 원문(받은 바이트)을 남겨, 두 라이브러리 로거에는 WARNING 아래 기록을 버리는 필터를 단다. worker 코드에서 HTTPX2를 쓰는 곳은 이 SDK뿐이다(GitHub 수집은 표준 라이브러리 HTTP를 쓴다).
- 호출별 줄 자체에는 CatchU 요청 ID가 없다. 큐 소비자는 요청 하나를 자식 프로세스 하나가 맡고 그 자식의 모든 로그 줄 앞에 `attemptId=`를 붙이므로([큐 소비자 「로그」](queue-consumer.md#로그)), 동시 처리를 늘려도 호출별 줄을 요청과 이을 수 있다.

## 만들 때 넘길 것

`ClaudeProvider(api_key, models)`. `api_key`는 값을 문자열·repr에 드러내지 않는 `AccessToken`이다. 큐 소비자는 키를 `CATCHU_GENERATION_API_KEY`에서 읽는다(운영 필수, SDK 환경변수 이름 `ANTHROPIC_API_KEY`를 피한다). 기동 때 검사한 뒤 환경변수에서 지우고 자식에 설정 객체로 넘긴다([큐 소비자 「설정」](queue-consumer.md#설정)). 운영 비밀 주입은 [EKS Secret 안내](../../deploy/aws/k8s/README.md#secret과-configmap)를 따른다. 운영 환경에 `ANTHROPIC_CUSTOM_HEADERS`를 두면 어댑터를 만들 때 실패한다(그 요청은 결함으로 끝난다). 프록시를 거쳐야 하는 운영 환경이면 이 어댑터와 GitHub 수집 전송 모두 바꿔야 한다.

## 의존성

`anthropic==1.13.0`(2026-10-09 게시, Python 3.10 이상, `httpx2>=2.0.0,<3`). worker의 HTTPX2 2.13.0을 그대로 쓰고, 잠금 파일에는 `anthropic`·`docstring-parser`·`jiter`·`sniffio`만 새로 들어갔다(기존 패키지 판본 변경 없음). 어댑터가 HTTPX2·HTTPCore2(2.13.0)를 직접 불러와, 둘을 개발 의존성이 아니라 실행 의존성으로 적었다.

## 시험

`tests/test_generation_claude.py`. SDK는 진짜를 쓰고 HTTP 전송만 가짜(`httpx2.MockTransport`)로 바꾸며 네트워크 연결은 막는다. 확인하는 것:

- 정상 응답: 요청 본문 전체(모델·최대 출력·지시문과 자료 칸·생각 끔·응답 모양 스키마·`inference_geo`), 압축하지 않은 응답 요청, 호출 시간 제한, 로그의 모델 ID·토큰 수·요청 ID가 응답에서 온 값인지
- `max_tokens` 하한, 호출 종류별 모델·생각 설정·응답 모양 스키마(생성·고쳐 쓰기 각각), 받지 않는 모델 거부
- 환경변수로 주소·키가 바뀌지 않음, `ANTHROPIC_CUSTOM_HEADERS` 거부, 기본 전송이 프록시 환경변수를 쓰지 않음, redirect를 따라가지 않음
- SDK DEBUG 로그(루트·SDK 로거 DEBUG, 하위 로거에 직접 단 핸들러, 만든 뒤 DEBUG로 바꿈)에 자료가 남지 않음
- SDK가 기본으로 다시 보내는 409·429·500·504·529(재시도를 권하는 머리글 포함), 시간 초과, 연결 실패에도 요청이 한 번뿐임. 두 번째 요청이면 성공하는 API에서도 호출 종류·모델과 관계없이 정해진 모델로 한 번만 보냄
- 호출 전체의 마감: 조각을 천천히 계속 보내 마감을 넘기면 시간 초과(생성 45초·고쳐 쓰기 20초), 마감 안에 다 오면 정상, 머리글이 마감 뒤에 오면 본문을 읽지 않음, 본문 끝이 마감 뒤에 오면 시간 초과. 시계는 시험용 합성 시계로 바꿔 실제로 기다리지 않는다
- 실제 HTTP 해석(HTTPCore2 아래 가짜 네트워크): 정상 응답, 프록시 환경변수가 있어도 api.anthropic.com:443에 바로 연결, 머리글·청크 구분 정보를 조금씩 보내거나 마지막 청크가 늦어도(정상·오류 응답) 정확히 45초에 끊김, HTTP 라이브러리 로그에 상태 설명·프로토콜 오류 원문이 남지 않음
- 기본 전송: 프록시·인증서 파일 환경변수를 읽지 않고 네트워크 백엔드를 감쌈
- 상태 코드별 원인 이름·오류 종류, 여러 상태 코드의 크레딧 소진, 로그·예외에 원문이 없고 SDK 예외가 이어지지 않음
- 거절·출력 상한에서 잘림·그 밖의 멈춤, 응답 값 목록·모양 확인, 응답 본문 상한(넘음·딱 맞음·작은 조각의 합이 넘음), 압축된 응답, 모양이 맞지 않는 HTTP 200 응답(잘못된 UTF-8·큰 정수·깊은 중첩 포함)
- 생성 흐름과 이어 돌린 정상 생성과 원인별 전체 호출 실패

응답은 공식 문서 모양을 본뜬 합성 값이다. 실제 API의 응답 시간·토큰 수·결과 품질은 이 시험으로 알 수 없다.

## 판정 공급자 (CR3)

CR3부터 생성 제공자 옆에 판정 공급자가 하나 더 붙는다. 판정 공급자는 글을 쓰지 않고 참일 확률·고르기·점수로만 답한다. 질문·적용 규칙과 켜고 끄기는 [판정](generation-judgement.md)에 있고, 여기는 호출 설정만 적는다.

| 공급자 | 코드 | 설정 |
|---|---|---|
| OpenAI Decisions(기본) | `app/judgement/openai_judge.py` | 공식 `openai` SDK의 `client.decisions.create`, 모델 `gpt-6-luna`(이 API가 받는 유일한 모델). 접속 주소는 클라이언트 지역 지정 `data_residency="us"`로 `https://us.api.openai.com/v1`에 고정한다(이 값이 있으면 SDK가 `OPENAI_BASE_URL`을 읽지 않는다). 키는 `CATCHU_JUDGEMENT_API_KEY` 값만 생성자 인자로 넘겨 `OPENAI_API_KEY`를 읽지 않게 하고, `OPENAI_CUSTOM_HEADERS`가 있으면 만들지 않으며, SDK가 환경에서 읽는 `OPENAI_ORG_ID`·`OPENAI_PROJECT_ID`·`OPENAI_ADMIN_KEY`는 만든 뒤 지운다. `max_retries=0`, 호출 시간 제한 20초, HTTP 전송은 생성 제공자와 같은 보호(프록시 환경변수 무시·redirect 안 따라감·응답 본문 256 KiB·압축 거부·호출 전체 마감, `guarded_transport`)를 쓴다. 지시문은 `developer`, 자료는 `user` 칸이다 |
| Claude(대체) | `app/judgement/claude.py` | 생성 제공자의 구조화 출력 호출(`ClaudeProvider.structured`)을 그대로 쓴다: `claude-haiku-5-5`, 생각 끔, `inference_geo="us"`, `max_retries=0`. 답 모양은 `{"answers": [[질문 id, 값], ...]}` 스키마로 받고, 출력 상한은 Catch 판정 2,000·재료 판정 8,000토큰(`max_tokens`)이다 |

공식 SDK에서 확인한 인자(`openai==3.46.0`의 `resources/decisions.py`·`types/decision_create_params.py`·`_client.py`, 2026-11-06):

- Decisions 요청이 받는 것은 `model`·`input`·`questions`(1~400개, predicate·choice·score)·`prompt_cache_key`·`prompt_cache_options`·`safety_identifier`뿐이다. **요청마다 응답 저장을 끄는 인자(`store`), 출력 토큰 상한 인자, 요청 단위 처리 지역 인자는 없다.** 그래서 저장 끔은 보내지 않고(비기능 요구 NFR1.5의 「없으면 그대로 보내고 고지 v3에 적는다」), 출력 크기는 질문 수 상한과 응답 본문 상한으로 묶으며, 처리 지역은 클라이언트의 `data_residency`로 정한다. 공식 안내의 기본 보관(남용 감시 기록 최대 30일, 앱 상태 보관 없음)과 미국 지역 처리는 [API 데이터 관리 안내](https://developers.openai.com/api/docs/guides/your-data)로 확인해(2026-11-06) 고지 v3 3절에 적었다.
- 답은 질문 순서대로 오고 질문마다 `predicate`(`probability`)·`choice`(`probabilities[].value·probability`)·`score`(`probabilities[].label·probability`)·`refusal` 가운데 하나다. 거절한 질문은 답이 없는 것으로 본다. 점수는 우리가 붙인 단계 이름 1~5 가운데 확률이 가장 큰 단계로 읽는다.
- OpenAI SDK는 응답 본문을 읽다 난 상한 초과 예외를 감싸지 않고 그대로 올려, 어댑터가 따로 받아 읽을 수 없는 응답으로 끝낸다. 그 밖의 실패는 시간 초과(`TimeoutError`), 연결·상태 오류(`JUDGEMENT_CALL_FAILED`), 모양이 틀린 응답(`JUDGEMENT_RESPONSE_UNREADABLE`)으로 나눈다. 다시 보내지 않는다.
- 운영 로그 「판정 공급자 응답」·「판정 공급자 실패」에는 공급자·호출 종류·모델 ID·토큰 수·답 수·거절 수·걸린 시간·요청 ID·원인 이름·상태 코드만 남긴다. SDK DEBUG 로그(`OPENAI_LOG=debug`)는 요청 본문을 남기므로 `openai` 로거와 그 하위에 INFO 아래 기록을 버리는 필터를 단다.

의존성: `openai==3.46.0`(2026-11-05 게시, Python 3.9 이상, `httpx2>=2.12.0,<3`). 잠금 파일에는 `openai` 하나만 새로 들어갔다(나머지 의존성 `anyio`·`httpx2`·`jiter`·`pydantic`·`sniffio`·`typing-extensions`는 이미 있었다). 의존성 취약점 검사(`uv audit`)는 2026-11-06에 알려진 취약점 없음이었다.

시험은 `tests/test_judgement.py`다. 두 어댑터 모두 진짜 SDK에 가짜 HTTP 전송을 넣어, 주소·키·환경변수 무시·다시 시도 없음·redirect·응답 상한·시간 초과·로그에 원문 없음과, 같은 요청이면 두 공급자의 질문 집합이 같다는 것(S2)을 본다. 이 시험은 실제 OpenAI API를 부르지 않는다. 별도 실제 호출은 CR3 FR10과 [11/14 로컬 실측](https://github.com/JminAILab/CatchU/issues/450#issuecomment-6858511860)에서 확인했다.

## 남은 확인

2026-11-06 FR10 실제 OpenAI 호출은 판정 실패 0, 가장 긴 재료 판정 2.4초였다(CR3 `code-summary.md` 「FR10 확인」). 기본 보관 기간은 위 공식 안내로 확인했다. 이 로컬 결과와 운영 설정 적용, 아래의 개별 오류·Console 확인은 구분한다.

| 남은 일 | 시작 조건 |
|---|---|
| 어댑터를 거친 실제 오류 응답(지출 상한·크레딧 소진·과부하)의 모양 확인. 응답 시간·토큰·설정 수용은 2026-10-16~18 로컬 실제 호출로 확인했다 | 팀장의 호출 허가(자료 범위·비용 한도) |
| EKS worker 로그의 `판정 공급자 응답`·`판정 공급자 실패`로 실제 판정 호출 결과 확인. 11/6 FR10·11/14 실측은 로컬이며, EKS의 OpenAI 주소 443 연결 성공은 판정 응답 확인이 아니다 | EKS 판정 호출 로그 확인 |
| Console 조직·작업 공간(미국 고정·지출 상한)·등급 확인 | 팀장(#119의 남은 조치) |

운영 키 주입은 EKS Secret 설정과 [11/18 실제 생성](https://github.com/JminAILab/CatchU/issues/276#issuecomment-6979461733)으로 확인했다. OpenAI 판정 설정도 EKS worker에 적용돼 있으나, [C05 기록](https://github.com/JminAILab/CatchU/issues/37#issuecomment-7000321920)의 해당 주소 연결 성공을 판정 응답 품질·오류 검증으로 넓혀 읽지 않는다. OpenAI 판정의 실제 호출은 11/6 FR10·[11/14 로컬 실측](https://github.com/JminAILab/CatchU/issues/450#issuecomment-6858511860)에서 봤다. EKS 판정 응답·실패와 위 오류·Console 확인은 별개다.

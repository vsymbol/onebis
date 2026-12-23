const encoder = new TextEncoder()

/** 生成标准 SSE 响应，供 MSW 模拟流式接口。 */
export function sse(chunks: string[], init?: ResponseInit): Response {
  return new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(encoder.encode(chunk))
        controller.close()
      },
    }),
    { headers: { 'content-type': 'text/event-stream' }, ...init },
  )
}

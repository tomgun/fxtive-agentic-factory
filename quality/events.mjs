// One record per executed test. Skip/todo and harness failures cannot serve as evidence.
export default async function* events(source) {
  for await (const { type, data } of source) {
    if (type !== 'test:pass' && type !== 'test:fail') continue
    yield JSON.stringify({
      name: data.name,
      file: data.file,
      state: data.skip || data.todo ? 'skip' : type.slice(5),
      reason: data.details?.error?.message,
      code: data.details?.error?.cause?.code,
    }) + '\n'
  }
}

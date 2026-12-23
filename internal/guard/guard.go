package guard

import "fmt"

type failure string

func Stop(msg string, args ...any) { panic(failure(fmt.Sprintf(msg, args...))) }
func Must(err error) {
	if err != nil {
		Stop("%s", err)
	}
}
func Need(ok bool, msg string, args ...any) {
	if !ok {
		Stop(msg, args...)
	}
}
func Guarded(f func()) (err error) {
	defer func() {
		if v := recover(); v != nil {
			if x, ok := v.(failure); ok {
				err = fmt.Errorf("%s", x)
			} else {
				panic(v)
			}
		}
	}()
	f()
	return
}

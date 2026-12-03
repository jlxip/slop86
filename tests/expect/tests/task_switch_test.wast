(module
  (type $t0 (func))
  (type $t1 (func (param i32)))
  (type $t2 (func (param i32 i32)))
  (type $t3 (func (param i32 i32 i32)))
  (type $t4 (func (result i32)))
  (type $t5 (func (result i64)))
  (type $t6 (func (param i32) (result i32)))
  (type $t7 (func (param i32 i32) (result i32)))
  (type $t8 (func (param i32) (result i64)))
  (type $t9 (func (param f32) (result i32)))
  (type $t10 (func (param f64) (result i32)))
  (type $t11 (func (param i32 i64)))
  (type $t12 (func (param i64 i32)))
  (type $t13 (func (param i64 i32) (result i32)))
  (type $t14 (func (param i64 i32) (result i64)))
  (type $t15 (func (param f32 i32)))
  (type $t16 (func (param i32 i32 i32) (result i32)))
  (type $t17 (func (param i64 i32 i32)))
  (type $t18 (func (param i32 i64 i32)))
  (type $t19 (func (param i32 i64 i32) (result i32)))
  (type $t20 (func (param i32 i64 i64 i32) (result i32)))
  (import "e" "task_switch_test_jit" (func $e.task_switch_test_jit (type $t1)))
  (import "e" "fpu_fadd" (func $e.fpu_fadd (type $t18)))
  (import "e" "instr_F4" (func $e.instr_F4 (type $t0)))
  (import "e" "exit_jit" (func $e.exit_jit (type $t0)))
  (import "e" "m" (memory {normalised output}))
  (func $f (export "f") (type $t1) (param $p0 i32)
    (local $l0 i32) (local $l1 i32) (local $l2 i32) (local $l3 i32) (local $l4 i32) (local $l5 i32) (local $l6 i32) (local $l7 i32) (local $l8 i32) (local $l9 i32) (local $l10 i32) (local $l11 i32) (local $l12 i64) (local $l13 i64) (local $l14 i32) (local $l15 i32) (local $l16 i32) (local $l17 i32) (local $l18 i32) (local $l19 i64) (local $l20 i64) (local $l21 i32) (local $l22 i64) (local $l23 i64) (local $l24 i64) (local $l25 i64) (local $l26 i64) (local $l27 i32) (local $l28 i32) (local $l29 i32) (local $l30 i32)
    (set_local $l0
      (i32.load
        (i32.const 64)))
    (set_local $l1
      (i32.load
        (i32.const 68)))
    (set_local $l2
      (i32.load
        (i32.const 72)))
    (set_local $l3
      (i32.load
        (i32.const 76)))
    (set_local $l4
      (i32.load
        (i32.const 80)))
    (set_local $l5
      (i32.load
        (i32.const 84)))
    (set_local $l6
      (i32.load
        (i32.const 88)))
    (set_local $l7
      (i32.load
        (i32.const 92)))
    (set_local $l8
      (i32.const 0))
    (block $B0
      (block $B1
        (loop $L2
          (br_if $B0
            (i32.ge_u
              (get_local $l8)
              (i32.const 100003)))
          (block $B3
            (block $B4
            )
            (set_local $l8
              (i32.add
                (get_local $l8)
                (i32.const 2)))
            (if $I5
              (i32.and
                (i32.load8_u
                  (i32.const 580))
                (i32.const 12))
              (then
                (call $e.task_switch_test_jit
                  (i32.const 0))
                (br $B1)))
            (set_local $l9
              (i32.and
                (i32.add
                  (i32.load8_u
                    (i32.const 1032))
                  (i32.const 1))
                (i32.const 7)))
            (set_local $l10
              (i32.add
                (i32.mul
                  (get_local $l9)
                  (i32.const 16))
                (i32.const 1152)))
            (if $I6 (result i64)
              (tee_local $l11
                (i32.and
                  (i32.shr_u
                    (i32.load8_u
                      (i32.const 816))
                    (get_local $l9))
                  (i32.const 1)))
              (then
                (i32.store16
                  (i32.const 1040)
                  (i32.or
                    (i32.and
                      (i32.load16_u
                        (i32.const 1040))
                      (i32.const -513))
                    (i32.const 65)))
                (i64.const -4611686018427387904))
              (else
                (i64.load
                  (get_local $l10))))
            (set_local $l9
              (select
                (i32.const 32767)
                (i32.load16_u offset=8
                  (get_local $l10))
                (get_local $l11)))
            (set_local $l12)
            (set_local $l10
              (i32.load8_u
                (i32.const 1032)))
            (set_local $l11
              (i32.add
                (i32.mul
                  (get_local $l10)
                  (i32.const 16))
                (i32.const 1152)))
            (set_local $l13
              (i64.load
                (get_local $l11)))
            (set_local $l14
              (i32.load16_u offset=8
                (get_local $l11)))
            (set_local $l15
              (i32.and
                (get_local $l14)
                (i32.const 32767)))
            (set_local $l16
              (i32.and
                (get_local $l9)
                (i32.const 32767)))
            (set_local $l17
              (i32.load16_u
                (i32.const 1036)))
            (set_local $l18
              (i32.and
                (i32.shr_u
                  (i32.load8_u
                    (i32.const 816))
                  (get_local $l10))
                (i32.const 1)))
            (if $I7
              (i32.and
                (i32.and
                  (i32.and
                    (i32.and
                      (i32.and
                        (i32.eqz
                          (get_local $l18))
                        (i32.eq
                          (i32.and
                            (get_local $l17)
                            (i32.const 3840))
                          (i32.const 512)))
                      (i32.lt_u
                        (i32.sub
                          (get_local $l15)
                          (i32.const 15873))
                        (i32.const 1021)))
                    (i32.lt_u
                      (i32.sub
                        (get_local $l16)
                        (i32.const 15873))
                      (i32.const 1021)))
                  (i32.wrap/i64
                    (i64.shr_u
                      (i64.and
                        (get_local $l13)
                        (get_local $l12))
                      (i64.const 63))))
                (i64.eq
                  (i64.and
                    (i64.or
                      (get_local $l13)
                      (get_local $l12))
                    (i64.const 2047))
                  (i64.const 0)))
              (then
                (set_local $l19
                  (i64.or
                    (i64.or
                      (i64.and
                        (i64.shr_u
                          (get_local $l13)
                          (i64.const 11))
                        (i64.const 4503599627370495))
                      (i64.shl
                        (i64.extend_u/i32
                          (i32.sub
                            (get_local $l15)
                            (i32.const 15360)))
                        (i64.const 52)))
                    (i64.shl
                      (i64.extend_u/i32
                        (i32.and
                          (get_local $l14)
                          (i32.const 32768)))
                      (i64.const 48))))
                (set_local $l20
                  (i64.or
                    (i64.or
                      (i64.and
                        (i64.shr_u
                          (get_local $l12)
                          (i64.const 11))
                        (i64.const 4503599627370495))
                      (i64.shl
                        (i64.extend_u/i32
                          (i32.sub
                            (get_local $l16)
                            (i32.const 15360)))
                        (i64.const 52)))
                    (i64.shl
                      (i64.extend_u/i32
                        (i32.and
                          (get_local $l9)
                          (i32.const 32768)))
                      (i64.const 48))))
                (set_local $l21
                  (i64.gt_u
                    (i64.and
                      (get_local $l19)
                      (i64.const 9223372036854775807))
                    (i64.and
                      (get_local $l20)
                      (i64.const 9223372036854775807))))
                (set_local $l22
                  (select
                    (get_local $l19)
                    (get_local $l20)
                    (get_local $l21)))
                (set_local $l23
                  (select
                    (get_local $l20)
                    (get_local $l19)
                    (get_local $l21)))
                (set_local $l24
                  (i64.reinterpret/f64
                    (f64.add
                      (f64.reinterpret/i64
                        (get_local $l22))
                      (f64.reinterpret/i64
                        (get_local $l23)))))
                (set_local $l25
                  (i64.reinterpret/f64
                    (f64.sub
                      (f64.reinterpret/i64
                        (get_local $l24))
                      (f64.reinterpret/i64
                        (get_local $l22)))))
                (set_local $l26
                  (i64.reinterpret/f64
                    (f64.sub
                      (f64.reinterpret/i64
                        (get_local $l23))
                      (f64.reinterpret/i64
                        (get_local $l25)))))
                (i32.store8
                  (i32.const {normalised output})
                  (i64.ne
                    (i64.and
                      (get_local $l26)
                      (i64.const 9223372036854775807))
                    (i64.const 0)))
                (set_local $l27
                  (i32.and
                    (i32.wrap/i64
                      (i64.shr_u
                        (get_local $l24)
                        (i64.const 52)))
                    (i32.const 2047)))
                (set_local $l28
                  (i32.ne
                    (get_local $l27)
                    (i32.const 0)))
                (set_local $l29
                  (i32.and
                    (i32.add
                      (get_local $l10)
                      (i32.const 1))
                    (i32.const 7)))
                (set_local $l30
                  (i32.add
                    (i32.mul
                      (get_local $l29)
                      (i32.const 16))
                    (i32.const 1152)))
                (i64.store
                  (get_local $l30)
                  (select
                    (i64.shl
                      (i64.or
                        (i64.and
                          (get_local $l24)
                          (i64.const 4503599627370495))
                        (i64.const 4503599627370496))
                      (i64.const 11))
                    (i64.const 0)
                    (get_local $l28)))
                (i32.store16 offset=8
                  (get_local $l30)
                  (i32.or
                    (i32.and
                      (i32.wrap/i64
                        (i64.shr_u
                          (get_local $l24)
                          (i64.const 48)))
                      (i32.const 32768))
                    (select
                      (i32.add
                        (get_local $l27)
                        (i32.const 15360))
                      (i32.const 0)
                      (get_local $l28)))))
              (else
                (call $e.fpu_fadd
                  (i32.const 1)
                  (get_local $l12)
                  (get_local $l9))))
            (set_local $l9
              (i32.load8_u
                (i32.const 1032)))
            (i32.store8
              (i32.const 816)
              (i32.or
                (i32.load8_u
                  (i32.const 816))
                (i32.shl
                  (i32.const 1)
                  (get_local $l9))))
            (i32.store8
              (i32.const 1032)
              (i32.and
                (i32.add
                  (get_local $l9)
                  (i32.const 1))
                (i32.const 7)))
            (i32.store
              (i32.const 560)
              (i32.or
                (i32.and
                  (i32.load
                    (i32.const 556))
                  (i32.const -4096))
                (i32.const 2)))
            (i32.store
              (i32.const 556)
              (i32.or
                (i32.and
                  (i32.load
                    (i32.const 556))
                  (i32.const -4096))
                (i32.const 3)))
            (i32.store
              (i32.const 64)
              (get_local $l0))
            (i32.store
              (i32.const 68)
              (get_local $l1))
            (i32.store
              (i32.const 72)
              (get_local $l2))
            (i32.store
              (i32.const 76)
              (get_local $l3))
            (i32.store
              (i32.const 80)
              (get_local $l4))
            (i32.store
              (i32.const 84)
              (get_local $l5))
            (i32.store
              (i32.const 88)
              (get_local $l6))
            (i32.store
              (i32.const 92)
              (get_local $l7))
            (call $e.instr_F4)
            (set_local $l0
              (i32.load
                (i32.const 64)))
            (set_local $l1
              (i32.load
                (i32.const 68)))
            (set_local $l2
              (i32.load
                (i32.const 72)))
            (set_local $l3
              (i32.load
                (i32.const 76)))
            (set_local $l4
              (i32.load
                (i32.const 80)))
            (set_local $l5
              (i32.load
                (i32.const 84)))
            (set_local $l6
              (i32.load
                (i32.const 88)))
            (set_local $l7
              (i32.load
                (i32.const 92)))
            (br $B0))
          (unreachable)))
      (i32.store
        (i32.const 64)
        (get_local $l0))
      (i32.store
        (i32.const 68)
        (get_local $l1))
      (i32.store
        (i32.const 72)
        (get_local $l2))
      (i32.store
        (i32.const 76)
        (get_local $l3))
      (i32.store
        (i32.const 80)
        (get_local $l4))
      (i32.store
        (i32.const 84)
        (get_local $l5))
      (i32.store
        (i32.const 88)
        (get_local $l6))
      (i32.store
        (i32.const 92)
        (get_local $l7))
      (call $e.exit_jit)
      (i32.store
        (i32.const 664)
        (i32.add
          (i32.load
            (i32.const 664))
          (get_local $l8)))
      (return))
    (i32.store
      (i32.const 64)
      (get_local $l0))
    (i32.store
      (i32.const 68)
      (get_local $l1))
    (i32.store
      (i32.const 72)
      (get_local $l2))
    (i32.store
      (i32.const 76)
      (get_local $l3))
    (i32.store
      (i32.const 80)
      (get_local $l4))
    (i32.store
      (i32.const 84)
      (get_local $l5))
    (i32.store
      (i32.const 88)
      (get_local $l6))
    (i32.store
      (i32.const 92)
      (get_local $l7))
    (i32.store
      (i32.const 664)
      (i32.add
        (i32.load
          (i32.const 664))
        (get_local $l8)))))

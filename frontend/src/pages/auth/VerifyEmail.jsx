/* eslint-disable react/prop-types */
import { useEffect, useRef, useState } from "react";
import OtpInput from "react-otp-input";
import { Link, useNavigate } from "react-router-dom";
import { BiArrowBack } from "react-icons/bi";
import { RxCountdownTimer } from "react-icons/rx";
import { useDispatch, useSelector } from "react-redux";
import { motion, useReducedMotion } from "framer-motion";
import { useTranslation } from "react-i18next";
import { sendOtp, signUp } from "../../services/operations/authAPI";
import Loading from "../../components/common/Loading";

const NUM_INPUTS = 6;
const spring = { type: "spring", stiffness: 420, damping: 24 };

const BASE_SHADOW =
  "inset 0px -1px 0px rgba(255,255,255,0.18), 0 0 0px rgba(255,214,10,0)";
const GLOW_SHADOW =
  "inset 0px -1px 0px rgba(255,214,10,0.9), 0 0 14px rgba(255,214,10,0.55)";

const cellRadius = (i, merged) => ({
  borderTopLeftRadius: !merged || i === 0 ? 8 : 0,
  borderBottomLeftRadius: !merged || i === 0 ? 8 : 0,
  borderTopRightRadius: !merged || i === NUM_INPUTS - 1 ? 8 : 0,
  borderBottomRightRadius: !merged || i === NUM_INPUTS - 1 ? 8 : 0,
});

function SuccessStage({ otp, status, t }) {
  const merged = status === "merge";
  const showSquare = status === "square" || status === "banner";

  return (
    <div className="flex flex-col items-center">
      <motion.div
        layout
        transition={{ type: "spring", stiffness: 220, damping: 26 }}
        className={`relative flex items-center justify-center ${
          showSquare ? "w-24 h-24 bg-yellow-50" : ""
        }`}
        style={{ borderRadius: showSquare ? 20 : 8 }}
      >
        {!showSquare && (
          <motion.div
            className="flex"
            initial={{ gap: 6 }}
            animate={{ gap: merged ? 0 : 6 }}
            transition={{ duration: 0.45, ease: "easeInOut" }}
          >
            {Array.from({ length: NUM_INPUTS }).map((_, i) => (
              <motion.div
                key={i}
                className="w-[48px] lg:w-[60px] aspect-square bg-richblack-800 text-richblack-5 text-lg font-semibold grid place-items-center"
                style={{ boxShadow: GLOW_SHADOW }}
                initial={cellRadius(i, false)}
                animate={cellRadius(i, merged)}
                transition={{ duration: 0.45 }}
              >
                {otp[i]}
              </motion.div>
            ))}
          </motion.div>
        )}

        {showSquare && (
          <>
            {[0, 0.25].map((delay) => (
              <motion.span
                key={delay}
                className="absolute inset-0 border-2 border-yellow-50 pointer-events-none"
                style={{ borderRadius: 20 }}
                initial={{ scale: 1, opacity: 0.7 }}
                animate={{ scale: 2.4, opacity: 0 }}
                transition={{ duration: 1.1, delay, ease: "easeOut" }}
              />
            ))}

            <svg
              viewBox="0 0 52 52"
              className="w-12 h-12 text-richblack-900"
              fill="none"
              stroke="currentColor"
              strokeWidth="5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <motion.path
                d="M13 27 L22 36 L40 16"
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: 0.45, delay: 0.15, ease: "easeOut" }}
              />
            </svg>
          </>
        )}
      </motion.div>

      {status === "banner" && (
        <motion.div
          role="status"
          aria-live="polite"
          className="mt-8 w-[min(420px,90vw)] bg-richblack-800 border border-yellow-50 rounded-md px-6 py-3 text-center"
          initial={{ clipPath: "inset(0 50% 0 50%)", opacity: 0 }}
          animate={{ clipPath: "inset(0 0% 0 0%)", opacity: 1 }}
          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
        >
          <p className="text-yellow-50 font-semibold text-lg">
            {t("pages.verify_email.success_title")}
          </p>
          <p className="text-richblack-100 text-sm mt-1">
            {t("pages.verify_email.success_desc")}
          </p>
        </motion.div>
      )}
    </div>
  );
}

function VerifyEmail() {
  const [otp, setOtp] = useState("");
  const [resendCount, setResendCount] = useState(0);
  const [status, setStatus] = useState("idle");
  const timers = useRef([]);
  const { t } = useTranslation();
  const { signupData, loading } = useSelector((state) => state.auth);
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (!signupData) {
      navigate("/signup");
    }
  }, []);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const runSuccess = (path) => {
    const at = (ms, fn) => timers.current.push(setTimeout(fn, ms));
    if (reduceMotion) {
      setStatus("banner");
      at(1500, () => navigate(path));
      return;
    }
    setStatus("merge");
    at(800, () => setStatus("square"));
    at(1700, () => setStatus("banner"));
    at(3400, () => navigate(path));
  };

  const handleVerifyAndSignup = (e) => {
    e.preventDefault();
    const { firstName, lastName, email, password, confirmPassword } = signupData;

    const handleNavigate = (path, ...rest) => {
      if (path === "/login") runSuccess(path);
      else navigate(path, ...rest);
    };

    dispatch(
      signUp(firstName, lastName, email, password, confirmPassword, otp, handleNavigate)
    );
  };

  const handleResend = () => {
    dispatch(sendOtp(signupData.email, navigate));
    setOtp("");
    setResendCount((c) => c + 1);
  };

  if (status !== "idle") {
    return (
      <div className="min-h-[calc(100vh-3.5rem)] grid place-items-center">
        <div className="p-4">
          <SuccessStage otp={otp} status={status} t={t} />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[calc(100vh-3.5rem)] grid place-items-center">
      {loading ? (
        <Loading />
      ) : (
        <div className="max-w-[500px] p-4 lg:p-8">
          <h1 className="text-richblack-5 font-semibold text-[1.875rem] leading-[2.375rem]">
            {t("pages.verify_email.title")}
          </h1>

          <p className="text-[1.125rem] leading-[1.625rem] my-4 text-richblack-100">
            {t("pages.verify_email.description")}
          </p>

          <form onSubmit={handleVerifyAndSignup}>
            <OtpInput
              value={otp}
              onChange={setOtp}
              numInputs={NUM_INPUTS}
              renderInput={(props, index) => (
                <motion.input
                  {...props}
                  placeholder={t("pages.verify_email.otp_placeholder")}
                   className="w-[50px] sm:w-[64px] lg:w-[76px] border-0 bg-richblack-800 rounded-[0.75rem] text-richblack-5 aspect-square text-center  lg:text-2xl font-semibold focus:border-0 focus:outline-2 focus:outline-yellow-50"
                  initial={
                    reduceMotion ? false : { opacity: 0, y: -14, boxShadow: BASE_SHADOW }
                  }
                  animate={{
                    opacity: 1,
                    y: 0,
                    boxShadow: otp[index] ? GLOW_SHADOW : BASE_SHADOW,
                    scale: otp[index] && !reduceMotion ? [1, 1.1, 1] : 1,
                  }}
                  transition={{
                    opacity: { duration: 0.25, delay: reduceMotion ? 0 : index * 0.06 },
                    y: { ...spring, delay: reduceMotion ? 0 : index * 0.06 },
                    boxShadow: { duration: 0.25 },
                    scale: { duration: 0.18 },
                  }}
                  whileFocus={reduceMotion ? undefined : { y: -2 }}
                />
              )}
              containerStyle={{
                justifyContent: "space-between",
                gap: "0 6px",
              }}
            />

            <motion.button
              type="submit"
              className="w-full bg-yellow-50 py-[12px] px-[12px] rounded-[8px] mt-6 font-medium text-richblack-900"
              whileHover={reduceMotion ? undefined : { scale: 1.02 }}
              whileTap={reduceMotion ? undefined : { scale: 0.97 }}
              transition={spring}
            >
              {t("pages.verify_email.submit")}
            </motion.button>
          </form>

          <div className="mt-6 flex items-center justify-between">
            <Link to="/signup">
              <p className="text-richblack-5 flex items-center gap-x-2 group">
                <BiArrowBack className="transition-transform duration-200 group-hover:-translate-x-1 motion-reduce:transition-none" />
                {t("pages.verify_email.back_to_signup")}
              </p>
            </Link>

            <button
              type="button"
              className="flex items-center text-blue-100 gap-x-2"
              onClick={handleResend}
            >
              <motion.span
                className="inline-flex"
                animate={{ rotate: reduceMotion ? 0 : resendCount * 360 }}
                transition={{ duration: 0.6, ease: "easeInOut" }}
              >
                <RxCountdownTimer />
              </motion.span>
              {t("pages.verify_email.resend")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default VerifyEmail;
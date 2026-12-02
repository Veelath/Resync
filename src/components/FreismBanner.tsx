import { motion } from 'motion/react';
import { FREISM_COURSE_LINE, FREISM_SECTION_LINE, FREISM_HEADING, FREISM_MEMBERS } from '../data/freism';
import './freism-banner.css';

export function FreismBanner() {
  return <section className="freism-banner" aria-labelledby="freism-heading">
    <div className="freism-wrap">
      <p className="freism-course">{FREISM_COURSE_LINE}</p>
      <p className="freism-section">{FREISM_SECTION_LINE}</p>
      <h2 id="freism-heading">{FREISM_HEADING}</h2>
      <ul className="freism-members">
        {FREISM_MEMBERS.map((member, i) => <motion.li
          key={member.image}
          className="freism-member"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: i * 0.08, ease: 'easeOut' }}
        >
          <img src={member.image} alt={`Photo of ${member.name}`} width={120} height={120} />
          <span>{member.name}</span>
        </motion.li>)}
      </ul>
    </div>
  </section>;
}
